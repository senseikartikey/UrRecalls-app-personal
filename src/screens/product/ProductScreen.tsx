import React, { JSX, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  View,
  StyleSheet,
  Platform,
  Keyboard,
  KeyboardAvoidingView,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Alert, // Added Alert import
} from 'react-native';
import { useTheme, Text as PaperText, TextInput, MD3Theme, ActivityIndicator } from 'react-native-paper';
import { NormalText, Touchable } from "~/components/generic";
import {
  FlatList,
  RefreshControl,
  Swipeable
} from "react-native-gesture-handler";
import {
  SifterSearch,
  get_recall_status,
  get_sifter_token,
  ProductRecallInfos,
  drug_search,
  fetchUserSavedProductsAPI,
  saveUserProductAPI,
  deleteUserProductAPI,
  UserProductType,
  UserSavedProduct as BackendUserSavedProduct,
  SaveUserProductPayload 
} from "~/network/network_request";
import { error, global, info, log, t, warn } from "~/utility/utility";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import mainStyles, { get_theme_color } from 'styles/main_styles';
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { SearchScreen } from '../search';
import FoodIcon, { foodToUrl } from "../food/FoodIcon";

const { height, width } = Dimensions.get("window");
const baseFontSize = width > 400 ? 18 : 16;
const basePadding = width > 400 ? 24 : 16;

type DisplayableProductInfo = {
  id: string; 
  name: string | { id?: string, name?: string }; 
  upc: string | string[]; 
  primary_image?: { image_path: string }; 
  brand?: string;
  description?: string; 
  [key: string]: any;
};

type DisplayableRecallData = { 
  recall_number: string;
  reason_for_recall?: string;
  product_description?: string; 
  [key: string]: any;
};

type FoodSearchResultType = {
  type: "food";
  product_info: DisplayableProductInfo;
  recall_data?: DisplayableRecallData[]; 
};

type DrugSearchResultType = {
  type: "drug";
  recall_data: DisplayableRecallData; 
};
type SearchResultType = FoodSearchResultType | DrugSearchResultType;

type UserSavedItemFE = {
  id: string;             
  name: string;
  type: UserProductType;
  image_path?: string;    
  description?: string;
  brand?: string;
};

type FlatListItemProps = {
  item: SearchResultType; 
  index: number;
  separators: {
    highlight: () => void;
    unhighlight: () => void;
    updateProps: (select: "leading" | "trailing", newProps: any) => void;
  };
};

function FlatListSwipeAction(
  theme: MD3Theme,
  isSaveAction: boolean,
  progress: Animated.AnimatedInterpolation<string | number>,
) {
  const backgroundColor = progress.interpolate({
    inputRange: [0, 0.4, 1],
    outputRange: [
      get_theme_color(theme, "surfaceVariant"),
      isSaveAction
        ? get_theme_color(theme, "secondaryContainer")
        : get_theme_color(theme, "errorContainer"),
      isSaveAction
        ? get_theme_color(theme, "primary")
        : get_theme_color(theme, "error"),
    ],
    extrapolate: "clamp",
  });

  const scale = progress.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.5, 1, 1.2],
    extrapolate: "clamp",
  });

  const iconName = isSaveAction ? "bookmark-plus" : "bookmark-remove";
  const label = isSaveAction ? t("save_action", {defaultValue: "Save"}) : t("unsave_action", {defaultValue: "Unsave"});

  return (
    <Animated.View style={[
      localStyles.swipeContainer, // Use localStyles
      { backgroundColor: backgroundColor as any }, 
      { alignItems: isSaveAction ? "flex-start" : "flex-end", paddingHorizontal: 20 },
    ]}>
      <Animated.View style={{ transform: [{ scale }], alignItems: "center" }}>
        <MaterialCommunityIcons name={iconName} size={baseFontSize * 2} color={get_theme_color(theme, "onPrimary")} />
        <NormalText style={{ color: get_theme_color(theme, "onPrimary"), fontWeight: "bold", fontSize: baseFontSize }}>
          {label}
        </NormalText>
      </Animated.View>
    </Animated.View>
  );
}

const ProductScreen = () => {
  const theme = useTheme<MD3Theme>(); 
  // const isDarkTheme = theme.dark; // No longer directly used for primaryTextColor etc.

  const navigation = useNavigation<any>();
  const isFocused = useIsFocused();

  const [mode, setMode] = useState<UserProductType>("food"); 
  const [results, setResults] = useState<SearchResultType[]>([]); 
  const [pageNumber, setPageNumber] = useState(1);
  const [canPaginate, setCanPaginate] = useState(true);
  const [isPaginating, setIsPaginating] = useState(false);
  const [prevQuery, setPrevQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [flatlistUpdate, setFlatlistUpdate] = useState(false); 
  const [hasToken, setHasToken] = useState(global.token != undefined); 
  const [shouldReset, setShouldReset] = useState(false); 
  const [isSavingOrUnsaving, setIsSavingOrUnsaving] = useState<{[key: string]: boolean}>({});

  const searchScreenRef = useRef<any>(null);
  const swipeableRef = useRef<any[]>([]);
  const savedProducts = useRef<UserSavedItemFE[]>([]); 

  async function fetchUserSavedData() {
    try {
      const backendSavedItems: BackendUserSavedProduct[] = await fetchUserSavedProductsAPI();
      savedProducts.current = backendSavedItems.map(item => ({
        id: item.product_id, 
        name: item.name,
        type: item.type,
        image_path: item.image_url,
        description: item.description,
        brand: item.brand,
      }));
      log(`Fetched user saved products from backend:`, savedProducts.current.length);
      setFlatlistUpdate((prev) => !prev); 
    } catch (e: any) { // Catch any to access e.message
      error("Failed to fetch user saved products from backend:", e.message);
    }
  }

  function isItemSavedOnBackend(searchItem: SearchResultType): boolean {
    if (!savedProducts?.current?.length) return false;
    let currentItemProductId: string | undefined;
    let currentItemType: UserProductType = searchItem.type;

    if (searchItem.type === "food") {
      currentItemProductId = Array.isArray(searchItem.product_info.upc) ? searchItem.product_info.upc[0] : searchItem.product_info.upc;
      if (!currentItemProductId && typeof searchItem.product_info.id === 'string') {
         currentItemProductId = searchItem.product_info.id; 
      }
    } else if (searchItem.type === "drug") {
      currentItemProductId = searchItem.recall_data.recall_number;
    }

    if (!currentItemProductId) return false;
    return savedProducts.current.some(savedItem =>
      savedItem.id === currentItemProductId && savedItem.type === currentItemType
    );
  }

  // Renamed from navigateToDetails to navigateToProductDetails to match definition
  function navigateToProductDetails(item: SearchResultType) {
    if (item.type === "food") {
      const productInfo = item.product_info;
      const recallData = item.recall_data;
      if (!productInfo) {
        log("Trying to navigate with invalid food data.");
        return;
      }
      navigation.navigate("FoodDetails", { Pinfo: productInfo, recallData: recallData || [] });
    } else if (item.type === "drug") {
      navigation.navigate("DrugDetails", { recallData: item.recall_data });
    }
  }

  function searchForProduct(currentSearchQuery: string, currentPageNumber: number) {
    if (currentSearchQuery.trim() === "") {
      setResults([]);
      (searchScreenRef.current as any)?.search_no_results();
      return;
    }
    if (mode === "food") {
      if (currentPageNumber === 1) setCanPaginate(true);
      get_sifter_token(); 
      (searchScreenRef.current as any)?.search_start();
      setIsPaginating(currentPageNumber > 1); 

      SifterSearch(currentSearchQuery, "query", currentPageNumber)
        .then(async (sifterResults) => { 
          (searchScreenRef.current as any)?.search_end();
          log("Sifter Solutions data:", sifterResults.Pinfo);
          if (!sifterResults.Pinfo || sifterResults.Pinfo.length === 0) {
            if (currentPageNumber === 1) {
              setResults([]);
              (searchScreenRef.current as any)?.search_no_results();
            } else {
              setCanPaginate(false);
            }
            return;
          }
          let newFoodResults: FoodSearchResultType[] = sifterResults.Pinfo.map((info: DisplayableProductInfo) => ({
            type: "food" as "food",
            product_info: info,
            recall_data: undefined, 
          }));
          const recallPayload: ProductRecallInfos[] = newFoodResults.map(foodItem => ({
            name: typeof foodItem.product_info.name === 'string' ? foodItem.product_info.name : 
                  (foodItem.product_info.name && typeof foodItem.product_info.name.name === 'string' ? foodItem.product_info.name.name : 'N/A'),
            upc: Array.isArray(foodItem.product_info.upc) ? foodItem.product_info.upc : [foodItem.product_info.upc].filter(Boolean) as string[],
          }));
          log("Recall status payload:", recallPayload);
          if (recallPayload.length > 0) {
            const recallStatuses = await get_recall_status(recallPayload);
            if (recallStatuses && recallStatuses.length === newFoodResults.length) {
              newFoodResults.forEach((foodItem, index) => {
                foodItem.recall_data = recallStatuses[index]?.filter((r:any) => r && Object.keys(r).length > 0) || [];
              });
            } else {
              warn("Recall status length mismatch or undefined.");
            }
          }
          info("Sifter and FDA Results (Food): ", newFoodResults);
          let combinedResults: SearchResultType[];
          if (currentPageNumber === 1) {
            combinedResults = [...newFoodResults];
          } else {
            const existingIds = new Set(results.map(r => r.type === 'food' ? r.product_info.id : null));
            const uniqueNewFoodResults = newFoodResults.filter(newItem => newItem.type === 'food' && !existingIds.has(newItem.product_info.id));
            combinedResults = [...results, ...uniqueNewFoodResults];
          }
          combinedResults.sort((a, b) => {
            const aRecalled = a.type === 'food' ? (a.recall_data && a.recall_data.length > 0) : (a.type === 'drug'); 
            const bRecalled = b.type === 'food' ? (b.recall_data && b.recall_data.length > 0) : (b.type === 'drug');
            return (bRecalled ? 1 : 0) - (aRecalled ? 1 : 0);
          });
          setResults(combinedResults);
          (searchScreenRef.current as any)?.search_success();
        })
        .catch((e) => {
          (searchScreenRef.current as any)?.search_end();
          error(e, "Failed to fetch Sifter product data.");
          Alert.alert(t("error_title", {defaultValue: "Error"}), t("failed_fetch_product_data", {defaultValue: "Failed to fetch product data."}));
        })
        .finally(() => {
          setRefreshing(false);
          setIsPaginating(false);
        });
    } else if (mode === "drug") {
      (searchScreenRef.current as any)?.search_start();
      drug_search(currentSearchQuery)
        .then((drugApiResults) => {
          (searchScreenRef.current as any)?.search_end();
          if (drugApiResults.length === 0) {
            setResults([]);
            (searchScreenRef.current as any)?.search_no_results();
            log("No drug results found.");
            return;
          }
          const newDrugResults: DrugSearchResultType[] = drugApiResults.map(recallItem => ({
            type: "drug" as "drug",
            recall_data: recallItem,
          }));
          setResults(newDrugResults);
          (searchScreenRef.current as any)?.search_success();
          log("Drug search results:", newDrugResults);
        })
        .catch((e) => {
          (searchScreenRef.current as any)?.search_end();
          error(e, "Failed to fetch drug data.");
          Alert.alert(t("error_title", {defaultValue: "Error"}), t("failed_fetch_drug_data", {defaultValue: "Failed to fetch drug data."}));
        })
        .finally(() => {
          setRefreshing(false); 
        });
    }
  }

  async function onProductSwipeLeft(index: number, searchItem: SearchResultType) {
    swipeableRef.current[index]?.close();
    if (isItemSavedOnBackend(searchItem)) {
      log("Product is already saved on backend.");
      return;
    }
    let payloadForSave: Omit<SaveUserProductPayload, 'user_id' | 'timestamp'> & { timestamp?: string };
    let displayItemName = "Item";
    let productNameForPayload: string;

    if (searchItem.type === "food") {
      const productInfo = searchItem.product_info;
      if (typeof productInfo.name === 'string') {
        productNameForPayload = productInfo.name;
      } else if (typeof productInfo.name === 'object' && productInfo.name && typeof productInfo.name.name === 'string') {
        productNameForPayload = productInfo.name.name;
      } else {
        productNameForPayload = "Unnamed Food Product";
      }
      displayItemName = productNameForPayload;
      payloadForSave = {
        product_id: Array.isArray(productInfo.upc) ? productInfo.upc[0] : productInfo.upc || productInfo.id,
        name: productNameForPayload, type: "food",
        upc: Array.isArray(productInfo.upc) ? productInfo.upc.join(',') : productInfo.upc,
        image_url: productInfo.primary_image ? foodToUrl(productInfo.primary_image.image_path) : undefined,
        description: productInfo.description, brand: productInfo.brand,
        recall_data: searchItem.recall_data,
      };
    } else { 
      const recallInfo = searchItem.recall_data;
      productNameForPayload = recallInfo.product_description || `Recalled Drug: ${recallInfo.recall_number}`;
      displayItemName = productNameForPayload;
      payloadForSave = {
        product_id: recallInfo.recall_number, name: productNameForPayload, type: "drug",
        description: recallInfo.reason_for_recall, recall_data: [recallInfo],
      };
    }
    const tempItemId = searchItem.type === 'food' ? searchItem.product_info.id : searchItem.recall_data.recall_number;
    if (!tempItemId) { // Ensure tempItemId is valid before using as key
        error("Cannot save/unsave: tempItemId is undefined for swipe action.");
        return;
    }
    setIsSavingOrUnsaving(prev => ({...prev, [tempItemId]: true}));
    try {
      await saveUserProductAPI(payloadForSave);
      log(`Successfully saved ${displayItemName} to backend.`);
      await fetchUserSavedData(); 
      Alert.alert(t("saved_success_title", {defaultValue: "Success"}), t("item_saved_message", {defaultValue: `${displayItemName} has been saved!`}));
    } catch (e: any) { 
      error("Failed to save product to backend:", e);
      Alert.alert(t("error_title", {defaultValue: "Error"}), t("failed_save_item_message", {defaultValue: `Could not save ${displayItemName}. ${e.message || "Please try again."}`}));
    } finally {
       setIsSavingOrUnsaving(prev => ({...prev, [tempItemId]: false}));
    }
  }

  async function onProductSwipeRight(index: number, searchItem: SearchResultType) {
    swipeableRef.current[index]?.close();
    if (!isItemSavedOnBackend(searchItem)) {
      log("Product is not saved on backend, cannot unsave.");
      return;
    }
    let productIdToDelete: string | undefined;
    let displayItemName = "Item";

    if (searchItem.type === "food") {
      productIdToDelete = Array.isArray(searchItem.product_info.upc) ? searchItem.product_info.upc[0] : searchItem.product_info.upc || searchItem.product_info.id;
       if (typeof searchItem.product_info.name === 'string') {
        displayItemName = searchItem.product_info.name;
      } else if (typeof searchItem.product_info.name === 'object' && searchItem.product_info.name && typeof searchItem.product_info.name.name === 'string') {
        displayItemName = searchItem.product_info.name.name;
      } else {
        displayItemName = "Food Product";
      }
    } else { 
      productIdToDelete = searchItem.recall_data.recall_number;
      displayItemName = searchItem.recall_data.product_description || "Drug";
    }

    if (!productIdToDelete) {
      error("Cannot unsave: Product ID is undefined.");
      return;
    }
    const tempItemId = searchItem.type === 'food' ? searchItem.product_info.id : searchItem.recall_data.recall_number;
    if (!tempItemId) { // Ensure tempItemId is valid
        error("Cannot save/unsave: tempItemId is undefined for swipe action (unsave).");
        return;
    }
    setIsSavingOrUnsaving(prev => ({...prev, [tempItemId]: true}));
    try {
      await deleteUserProductAPI(productIdToDelete);
      log(`Successfully unsaved ${displayItemName} from backend.`);
      await fetchUserSavedData(); 
      Alert.alert(t("unsaved_success_title", {defaultValue: "Success"}), t("item_unsaved_message", {defaultValue: `${displayItemName} has been unsaved!`}));
    } catch (e: any) { 
      error("Failed to unsave product from backend:", e);
      Alert.alert(t("error_title", {defaultValue: "Error"}), t("failed_unsave_item_message", {defaultValue: `Could not unsave ${displayItemName}. ${e.message || "Please try again."}`}));
    } finally {
      setIsSavingOrUnsaving(prev => ({...prev, [tempItemId]: false}));
    }
  }

  function FlatListItem({ item, index }: FlatListItemProps): JSX.Element {
    const productInfo = item.type === "food" ? item.product_info : null;
    const recallDataArr = item.type === "food" ? item.recall_data : (item.type === "drug" ? [item.recall_data] : []); 
    const drugInfo = item.type === "drug" ? item.recall_data : null;

    const imageUrl = mode === "food" && productInfo?.primary_image?.image_path ? foodToUrl(productInfo.primary_image.image_path) : null;
    const isCurrentlySaved = isItemSavedOnBackend(item);
    
    const tempItemId = item.type === 'food' && productInfo ? productInfo.id : (item.type === 'drug' && drugInfo ? drugInfo.recall_number : `item-${index}`);
    const isProcessingSwipe = tempItemId ? isSavingOrUnsaving[tempItemId] || false : false;

    // Restore original UI for name/description display
    let nameElement: JSX.Element;
    if (mode === "food" && productInfo) {
        let foodName = t("unnamed_product", {defaultValue: "Unnamed Product"});
        if (typeof productInfo.name === 'string') {
            foodName = productInfo.name;
        } else if (productInfo.name && typeof productInfo.name.name === 'string') {
            foodName = productInfo.name.name;
        }
        nameElement = <NormalText numberOfLines={2} style={mainStyles.bold}>{foodName}</NormalText>;
    } else if (mode === "drug" && drugInfo) {
        nameElement = <NormalText numberOfLines={2} style={mainStyles.bold}>{drugInfo.product_description ?? t("unnamed_drug", {defaultValue: "Unnamed Drug"})}</NormalText>;
    } else {
        nameElement = <NormalText numberOfLines={2} style={mainStyles.bold}>{t("unknown_item", {defaultValue: "Unknown Item"})}</NormalText>;
    }

    return (
      <Swipeable
        ref={(ref) => { swipeableRef.current[index] = ref }}
        leftThreshold={width * 0.2} 
        rightThreshold={width * 0.2}
        overshootLeft={false}
        overshootRight={false}
        onSwipeableOpen={(direction) => {
            if (direction === 'left') { 
                if (!isCurrentlySaved) onProductSwipeLeft(index, item);
                else swipeableRef.current[index]?.close(); 
            } else if (direction === 'right') { 
                if (isCurrentlySaved) onProductSwipeRight(index, item);
                else swipeableRef.current[index]?.close(); 
            }
        }}
        renderLeftActions={(progress) => FlatListSwipeAction(theme, true, progress)} 
        renderRightActions={(progress) => FlatListSwipeAction(theme, false, progress)} 
      >
        <View style={{ backgroundColor: theme.colors.background }}>
          <Touchable onPress={() => navigateToProductDetails(item)}>
            <View style={{ flexDirection: "row", paddingVertical: basePadding * 0.75, paddingHorizontal: basePadding }}>
              <View style={{ justifyContent: "center", alignItems: "center", width: basePadding * 4, height: basePadding * 4, marginRight: basePadding }}>
                {isProcessingSwipe ? (
                    <ActivityIndicator animating={true} color={theme.colors.primary} />
                ) : mode === "food" ? (
                  <FoodIcon url={imageUrl ?? ""} />
                ) : (
                  <MaterialCommunityIcons name={"pill"} color={theme.colors.onBackground} size={baseFontSize * 2.5} />
                )}
              </View>

              <View style={{ flex: 1, justifyContent: 'center' }}>
                {/* Use PaperText for consistency if NormalText is not PaperText based */}
                <PaperText variant="titleMedium" numberOfLines={2} style={{ fontWeight: 'bold', color: theme.colors.onBackground }}>
                    {nameElement.props.children} {/* Extract children from NormalText */}
                </PaperText>

                {mode === "food" && productInfo?.brand && (
                    <PaperText variant="bodySmall" style={{color: theme.colors.onSurfaceVariant}}>
                        {productInfo.brand}
                    </PaperText>
                )}
                <View style={{ flexDirection: "row", alignItems: "center", marginTop: 4 }}>
                  { (item.type === "food" && item.recall_data !== undefined) || item.type === "drug" ? (
                    <PaperText
                      variant="labelMedium"
                      style={{
                        fontWeight: "bold",
                        color: (recallDataArr && recallDataArr.length > 0) ? theme.colors.error : theme.colors.primary, 
                      }}
                    >
                      {t(
                        (recallDataArr && recallDataArr.length > 0) ? "recalled" : "notrecalled",
                        {defaultValue: (recallDataArr && recallDataArr.length > 0) ? "Recalled" : "Not Recalled"}
                      )}
                    </PaperText>
                  ) : (
                    mode === "food" && <ActivityIndicator size="small" style={{alignSelf: 'flex-start'}} /> 
                  )}
                </View>
              </View>
               {isCurrentlySaved && !isProcessingSwipe && (
                <View style={{ justifyContent: 'center', marginLeft: basePadding / 2 }}>
                    <MaterialCommunityIcons name="bookmark" size={baseFontSize * 1.5} color={theme.colors.primary} />
                </View>
                )}
            </View>
          </Touchable>
        </View>
      </Swipeable>
    );
  }

  useEffect(() => {
    if (isFocused) {
      log("ProductScreen focused, fetching Sifter token and user saved data.");
      if (mode === "food") {
        if (!hasToken) { 
          get_sifter_token()
            .then((success) => {
              setHasToken(success);
              if (success && prevQuery) searchForProduct(prevQuery, 1); 
            })
            .catch((e) => {
              error(e, "Failed to fetch Sifter token.");
              setHasToken(false);
            });
        }
      } else if (mode === "drug") {
        setHasToken(true); 
      }
      fetchUserSavedData(); 
    }
  }, [mode, isFocused]); 

  if (mode === "food" && !hasToken && !prevQuery) { 
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: theme.colors.background }}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <PaperText style={{marginTop: basePadding, color: theme.colors.onBackground}}>Loading Sifter data...</PaperText>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View style={[localStyles.container, { backgroundColor: theme.colors.background, paddingTop: basePadding * (Platform.OS === 'ios' ? 3 : 1) }]}>
            <View style={localStyles.pageHeading}>
              <PaperText variant="titleMedium" style={[localStyles.headingText, { color: theme.colors.onBackground }]}>
                {t("product_screen_tagline", {defaultValue: "In doubt? Search is one click away!"})}
              </PaperText>
            </View>

            <View style={localStyles.toggleContainer}>
              {(["food", "drug"] as UserProductType[]).map((m) => (
                <TouchableOpacity
                  key={m}
                  onPress={() => {
                    setMode(m);
                    setResults([]); 
                    setPrevQuery(""); 
                    if (searchScreenRef.current?.clearSearch) searchScreenRef.current.clearSearch();
                    setPageNumber(1);
                    setCanPaginate(true);
                  }}
                  style={[
                    localStyles.toggleButton,
                    {
                      backgroundColor: mode === m ? theme.colors.primary : theme.colors.surfaceVariant,
                      borderColor: mode === m ? theme.colors.primary : theme.colors.outline,
                    },
                  ]}
                >
                  <PaperText style={{ color: mode === m ? theme.colors.onPrimary : theme.colors.onSurfaceVariant, fontWeight: "bold" }}>
                    {m === "food" ? t("food_mode", {defaultValue: "FOOD"}) : t("drug_mode", {defaultValue: "DRUG"})}
                  </PaperText>
                </TouchableOpacity>
              ))}
            </View>

            <View style={{ flex: 1, width: '100%', marginTop: basePadding / 2 }}>
              <SearchScreen
                ref={searchScreenRef}
                search_text={t(mode === "food" ? "search_food_placeholder" : "search_drug_placeholder", {defaultValue: `What ${mode} product's got you curious?`})}
                search_label={t("search_products_label", {defaultValue: `Search ${mode === "food" ? "Foods" : "Drugs"}`})}
                shouldResetQuery={shouldReset}
                onResetHandled={() => setShouldReset(false)}
                search_try_start_callback={(query: string) => {
                  if (query.trim() === prevQuery.trim() && results.length > 0) { 
                      log("Same query, not re-searching unless list is empty.");
                      if (searchScreenRef.current?.search_end) searchScreenRef.current.search_end();
                      if (searchScreenRef.current?.search_success) searchScreenRef.current.search_success();
                      return;
                  }
                  setPageNumber(1); 
                  setRefreshing(true); 
                  setPrevQuery(query);
                  searchForProduct(query, 1);
                }}
                search_input_right={
                  <TextInput.Icon
                    icon={'close-circle'}
                    onPress={() => {
                      setResults([]);
                      setPageNumber(1);
                      setCanPaginate(true);
                      setRefreshing(false);
                      setPrevQuery("");
                      if (searchScreenRef.current?.clearSearch) searchScreenRef.current.clearSearch();
                    }}
                  />
                }
                data_list={results.length > 0 ? ( 
                  <FlatList
                    data={results}
                    extraData={[flatlistUpdate, savedProducts.current.length]} 
                    renderItem={FlatListItem}
                    keyExtractor={(item, index) => {
                      if (item.type === "food") return `food-${item.product_info.id?.toString() || index.toString()}`;
                      if (item.type === "drug") return `drug-${item.recall_data.recall_number?.toString() || index.toString()}`;
                      return `unknown-${index.toString()}`;
                    }}
                    refreshControl={
                      <RefreshControl
                        refreshing={refreshing && pageNumber === 1} 
                        onRefresh={() => {
                          if (prevQuery) { 
                            setRefreshing(true);
                            searchForProduct(prevQuery, 1); 
                          }
                        }}
                        colors={[theme.colors.primary]}
                        tintColor={theme.colors.primary}
                      />
                    }
                    onEndReached={() => {
                      if (mode === "food" && !isPaginating && canPaginate && prevQuery) { 
                        log("FlatList onEndReached, fetching next page");
                        setIsPaginating(true); 
                        searchForProduct(prevQuery, pageNumber + 1);
                        setPageNumber((prev) => prev + 1);
                      }
                    }}
                    onEndReachedThreshold={0.5} 
                    ListFooterComponent={isPaginating ? <ActivityIndicator style={{ marginVertical: basePadding }} animating={true} color={theme.colors.primary} /> : null}
                  />
                ) : null } 
              />
            </View>
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </View>
  );
};

export default ProductScreen;

const localStyles = StyleSheet.create({
  container: { 
    flexGrow: 1,
    justifyContent: "flex-start",
    alignItems: "center",
    padding: basePadding,
  },
  pageHeading: { 
    alignItems: 'center',
    paddingTop: basePadding,
    marginBottom: basePadding,
  },
  headingText: { 
    fontWeight: '600',
    fontSize: baseFontSize,
  },
  toggleContainer: { 
    flexDirection: "row",
    justifyContent: "center",
    marginBottom: basePadding / 2, 
  },
  toggleButton: { 
    paddingHorizontal: basePadding,
    paddingVertical: basePadding / 2.5,
    marginHorizontal: basePadding / 4,
    borderRadius: 8,
    borderWidth: 2,
  },
  swipeContainer: { 
    flex: 1,
    justifyContent: "center",
  }
});
