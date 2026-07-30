import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  TextInput,
  StyleSheet,
  SafeAreaView,
  Alert,
} from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import { NormalText, TextButton, Touchable } from "~/components/generic"; // Assuming these are your UI components

// Import types and API functions from your network_request file
import {
  UserProductType, // Renamed from ProductType if it was conflicting
  UserSavedProduct as BackendUserSavedProduct, // Alias to avoid conflict with local Item
  SaveUserProductPayload, // For constructing save payload
  fetchUserSavedProductsAPI,
  saveUserProductAPI,
  deleteUserProductAPI,
  SifterSearchByID, // Keep existing ones you need
  get_recall_status,
  ProductRecallInfos,
} from "~/network/network_request"; // Adjust path if necessary

// Local store imports (remove if fully migrating to backend)
import {
  // getAllProducts, // Replaced by fetchUserSavedProductsAPI
  // deleteProductByID, // Replaced by deleteUserProductAPI
  SavedItem as LocalStoreSavedItem, // Keep if needed for other parts or for type reference
  // toggleSaveStatus, // Replaced by saveUserProductAPI for undo
  ProductType as LocalStoreProductType, // Use UserProductType from network if same
} from "~/store";


import { useNavigation, useIsFocused } from "@react-navigation/native";
import styles, { em, get_theme_color } from "styles/main_styles"; // Your existing styles
import {
  Snackbar,
  useTheme,
  ActivityIndicator,
  Menu,
  Modal,
  Portal,
  MD3Theme, // Import MD3Theme for stronger typing if applicable
} from "react-native-paper";
import Icon from "react-native-vector-icons/Ionicons"; // Ensure this is installed
import FoodIcon, { foodToUrl } from "../food/FoodIcon"; // Your FoodIcon component
import Page from "~/FDAtest"; // Your FDAtest page/utility
import { error, t } from "~/utility/utility"; // Your utility functions
import { MaterialCommunityIcons } from "@expo/vector-icons"; // Ensure this is installed

// Frontend's representation of a saved item, after mapping from backend
// This type should align with what your UI components expect.
type Item = {
  id: string;             // This will be the backend's product_id
  name: string;
  type: UserProductType;  // Use UserProductType from network_request
  description?: string;
  image_path?: string;    // Mapped from backend's image_url
  brand?: string;
  upc?: string;
  recall_status: any[];   // Populated client-side after fetching recall info
  recall_data_original?: any[]; // To store original recall_data from backend if needed for re-save
  savedAt?: string;       // Mapped from backend's timestamp
  // Include any other fields the frontend component directly uses or manipulates
};

const getLocalStyles = (isDark: boolean) =>
  StyleSheet.create({
    container: {
      backgroundColor: isDark ? "#024B6D" : "#B6E8FF",
      flex: 1,
      paddingHorizontal: em * 0.5,
    },
    headerContainer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: em * 0.5,
      width: "100%",
    },
    headerText: {
      color: isDark ? "#B6E8FF" : "#024B6D",
      fontSize: 36,
      fontWeight: "bold",
      textAlign: "center",
      marginTop: em * 2,
    },
    searchBarContainer: {
      flexDirection: "row",
      alignItems: "center",
      borderWidth: 1,
      borderColor: isDark ? "#B6E8FF" : "#024B6D",
      borderRadius: em * 0.5,
      paddingHorizontal: em * 0.5,
      marginHorizontal: em * 0.8,
      marginVertical: em * 0.5,
      backgroundColor: "transparent",
    },
    searchInput: {
      flex: 1,
      height: 40,
      color: isDark ? "#B6E8FF" : "#024B6D",
      paddingLeft: em * 0.5,
    },
    filterIconContainer: {
      padding: em * 0.5,
    },
    productCard: {
      backgroundColor: isDark ? "#B6E8FF" : "#024B6D",
      borderWidth: 0.5,
      borderColor: isDark ? "#024B6D" : "#B6E8FF",
      borderRadius: 12,
      marginHorizontal: em * 0.3,
      marginVertical: em * 0.3,
      overflow: "hidden",
    },
    productText: {
      color: isDark ? "#024B6D" : "#B6E8FF",
      textAlign: "left",
      fontSize: 16,
    },
  });

export const SavedScreen = () => {
  const theme = useTheme<MD3Theme>(); // Strongly type theme if using MD3
  const isDark = theme.dark;
  const dynamicStyles = getLocalStyles(isDark);
  const navigation = useNavigation<any>();

  // State for filters
  const [nameFilter, setNameFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState<UserProductType | "">("");

  // UI State
  const [data, setData] = useState<Item[]>([]);
  const [itemToUndoDelete, setItemToUndoDelete] = useState<Item | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [snackBarVisible, setSnackbarVisible] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [typeFilterVisible, setTypeFilterVisible] = useState(false);

  const isFocused = useIsFocused();
  const [rerenderListFlag, updateRerenderListFlag] = useState(false);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      // fetchUserSavedProductsAPI now handles getting the userId via Clerk internally
      const backendItems: BackendUserSavedProduct[] = await fetchUserSavedProductsAPI();

      // Map backend items to frontend Item structure
      const mappedItems: Item[] = backendItems.map(backendItem => ({
        id: backendItem.product_id, // Use product_id from backend as frontend's id
        name: backendItem.name,
        type: backendItem.type,
        description: backendItem.description,
        image_path: backendItem.image_url, // Map image_url to image_path
        brand: backendItem.brand,
        upc: backendItem.upc,
        recall_status: [], // Initialize, will be populated below
        recall_data_original: backendItem.recall_data, // Store original recall_data
        savedAt: backendItem.timestamp, // Map timestamp to savedAt
      }));

      // Augment food items with recall status from Sifter (existing logic)
      const foodItemsToQuery = mappedItems.filter(it => it.type === "food" && it.id);
      if (foodItemsToQuery.length > 0) {
        const foodProductInfos: ProductRecallInfos[] = await Promise.all(
          foodItemsToQuery.map(async (it) => {
            const sifterId = typeof it.id === 'string' ? it.id.replace(/^f/i, "") : String(it.id);
            const sifterResult = await SifterSearchByID(sifterId);
            return { name: sifterResult.Pinfo.name, upc: sifterResult.Pinfo.upc ? (Array.isArray(sifterResult.Pinfo.upc) ? sifterResult.Pinfo.upc : [sifterResult.Pinfo.upc]) : [] };
          })
        );

        if (foodProductInfos.length > 0) {
            const recallStatuses = await get_recall_status(foodProductInfos);
            if (recallStatuses) {
                let statusIdx = 0;
                mappedItems.forEach((item) => {
                  if (item.type === "food" && statusIdx < recallStatuses.length) {
                    // Ensure recallStatuses[statusIdx] is not undefined before slice
                    item.recall_status = recallStatuses[statusIdx] ? (recallStatuses[statusIdx].slice(0, -1) || []) : [];
                    statusIdx++;
                  }
                });
            }
        }
      }

      // Client-side filtering (as backend GET doesn't specify filtering params yet)
      let processedData = mappedItems;
      if (nameFilter) {
        processedData = processedData.filter(it =>
          (it.name?.toLowerCase() || '').includes(nameFilter.toLowerCase()) ||
          (it.description?.toLowerCase() || '').includes(nameFilter.toLowerCase())
        );
      }
      if (typeFilter) {
        processedData = processedData.filter(it => it.type.toLowerCase() === typeFilter.toLowerCase());
      }

      setData(processedData);

    } catch (e: any) {
      error(e); // Your existing error handler
      Alert.alert(
        t("error_fetching_title", { defaultValue: "Error" }), 
        t("error_fetching_saved_items", { defaultValue: e.message || "Could not fetch your saved items."})
      );
    } finally {
      setIsLoading(false);
      updateRerenderListFlag(f => !f);
    }
  }, [nameFilter, typeFilter]); // Dependencies for fetchData

  useEffect(() => {
    if (isFocused) {
      fetchData();
    }
  }, [isFocused, fetchData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  const handleDelete = async (itemToDelete: Item) => {
    try {
      // itemToDelete.id is the backend's product_id
      await deleteUserProductAPI(itemToDelete.id);
      setItemToUndoDelete(itemToDelete);
      setSnackbarVisible(true);
      setData((currentData) => currentData.filter((item) => item.id !== itemToDelete.id));
    } catch (e: any) {
      error(e);
      Alert.alert(
        t("error_deleting_title", { defaultValue: "Delete Error" }), 
        t("error_deleting_item", { defaultValue: e.message || "Could not delete item." })
      );
    }
  };

  const handleUndoDelete = async () => {
    if (!itemToUndoDelete) return;
    try {
      const itemToRestore = itemToUndoDelete;

      // Construct the payload for saveUserProductAPI.
      const payloadForSave: Omit<SaveUserProductPayload, 'user_id' | 'timestamp'> & { timestamp?: string } = {
        product_id: itemToRestore.id,
        name: itemToRestore.name,
        type: itemToRestore.type,
        upc: itemToRestore.upc,
        image_url: itemToRestore.image_path, // Map image_path back to image_url
        recall_data: itemToRestore.recall_data_original, // Send original recall_data if available
        description: itemToRestore.description,
        brand: itemToRestore.brand,
        timestamp: itemToRestore.savedAt, // Send original savedAt as timestamp
      };

      const restoredItemFromAPI = await saveUserProductAPI(payloadForSave);

      // Map the response from saveUserProductAPI back to frontend Item structure
      const newlyAddedItem: Item = {
        id: restoredItemFromAPI.product_id,
        name: restoredItemFromAPI.name,
        type: restoredItemFromAPI.type,
        description: restoredItemFromAPI.description,
        image_path: restoredItemFromAPI.image_url,
        brand: restoredItemFromAPI.brand,
        upc: restoredItemFromAPI.upc,
        recall_status: itemToRestore.recall_status, // Preserve client-side fetched recall status
        recall_data_original: restoredItemFromAPI.recall_data,
        savedAt: restoredItemFromAPI.timestamp,
      };

      setData((currentData) => [newlyAddedItem, ...currentData]);
      setItemToUndoDelete(null);
      setSnackbarVisible(false);
    } catch (e: any) {
      error(e);
      Alert.alert(
        t("error_undo_title", { defaultValue: "Undo Error" }), 
        t("error_undo_delete", { defaultValue: e.message || "Could not undo delete." })
      );
    }
  };

  const navigateToDetails = async (item: Item) => {
    // id is already the backend's product_id
    const sifterId = item.type === "food" && typeof item.id === 'string' ? item.id.replace(/^f/i, "") : item.id;

    if (item.type === "drug") {
      const drugRecallObject = item.recall_data_original && item.recall_data_original.length > 0 ? item.recall_data_original[0] : (item.recall_status && item.recall_status.length > 0 ? item.recall_status[0] : null) ;
      if (drugRecallObject && Object.keys(drugRecallObject).length > 0) {
        navigation.navigate("DrugDetails", { recallData: drugRecallObject });
      } else {
        Alert.alert(
          t("no_recall_data_title", { defaultValue: "No Recall Data" }), 
          t("no_recall_data_drug", { defaultValue: "Could not find recall info for this drug." })
        );
      }
    } else if (item.type === "food") {
      try {
        setIsLoading(true);
        const sifterResult = await SifterSearchByID(sifterId); // sifterId is product_id
        const pageData = await Page(sifterResult.Pinfo);
        setIsLoading(false);
        navigation.navigate("FoodDetails", {
          Pinfo: pageData.Pinfo,
          recallData: item.recall_status, // Use client-augmented recall_status
        });
      } catch(e: any) {
        setIsLoading(false);
        error(e);
        Alert.alert(
          t("error_food_details_title", { defaultValue: "Food Details Error" }), 
          t("error_fetching_food_details", { defaultValue: "Could not fetch food details." })
        );
      }
    }
  };

  const renderRightActions = (item: Item) => (
    <View style={{ width: em * 6, justifyContent: "center", alignItems: "center" }}>
      <TouchableOpacity
        onPress={() => handleDelete(item)}
        style={{ width: "100%", height: "100%", backgroundColor: "red", justifyContent: "center", alignItems: "center" }}
      >
        <Text style={{ color: "#FFF", fontWeight: "bold" }}>{t("delete", { defaultValue: "Delete" })}</Text>
      </TouchableOpacity>
    </View>
  );

  const renderItem = ({ item }: { item: Item }) => {
    const recallKey = item.recall_status && item.recall_status.length === 0 ? "notrecalled" : "recalled";
    const recallDefaultText = item.recall_status && item.recall_status.length === 0 ? "Not Recalled" : "Recalled";

    return (
      <Swipeable friction={2} rightThreshold={40} renderRightActions={() => renderRightActions(item)}>
        <Touchable onPress={() => navigateToDetails(item)}>
          <View
            style={[
              dynamicStyles.productCard,
              { paddingVertical: 0.75 * em, paddingHorizontal: 1 * em, flexDirection: "row", alignItems: "center" },
            ]}
          >
            <View style={{ justifyContent: "center", marginRight: em }}>
              {item.type === "food" && item.image_path ? (
                <FoodIcon url={foodToUrl(item.image_path)} />
              ) : item.type === "drug" ? (
                <MaterialCommunityIcons name="pill" color={get_theme_color(theme, "onPrimaryContainer")} size={em * 3} />
              ) : (
                <MaterialCommunityIcons name="help-circle-outline" color={get_theme_color(theme, "onPrimaryContainer")} size={em * 3} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <NormalText
                numberOfLines={2}
                style={[{ fontWeight: "bold" }, dynamicStyles.productText]}
                text={item.name || (item.type === "drug" && item.description) || t("unknown_product", { defaultValue: "Unknown Product" })}
              />
              <NormalText
                style={{
                  fontWeight: "bold",
                  color: item.recall_status && item.recall_status.length === 0 ? "limegreen" : "red",
                }}
              >
                {t(recallKey, { defaultValue: recallDefaultText })}
              </NormalText>
            </View>
          </View>
        </Touchable>
      </Swipeable>
    );
  };

  const renderEmptyList = () => (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", marginTop: em * 5 }}>
      {isLoading && data.length === 0 ? (
        <ActivityIndicator animating={true} size="large" color={theme.colors.primary} />
      ) : (
        <NormalText style={{ fontWeight: "bold", textAlign: "center", fontSize: em * 1.2, color: theme.colors.onBackground }}>
          {t("no_items_saved", { defaultValue: "No items saved yet." })}
        </NormalText>
      )}
    </View>
  );
  
  // const [nameFilterVisible, setNameFilterVisible] = useState(false); // Manage if using name filter modal

  return (
    <SafeAreaView style={[styles.Page, dynamicStyles.container]}>
      {/* Name Filter Modal (if used) */}
      {/* <Portal><Modal visible={nameFilterVisible} ... /></Portal> */}

      <View style={dynamicStyles.headerContainer}>
        <NormalText style={dynamicStyles.headerText}>{t("saved_products_header", { defaultValue: "Saved Products" })}</NormalText>
      </View>

      <View style={dynamicStyles.searchBarContainer}>
        <TextInput
          style={dynamicStyles.searchInput}
          placeholder={t("search_products_placeholder", { defaultValue: "Search by name..." })}
          placeholderTextColor={isDark ? "#B6E8FF" : "#024B6D"}
          value={nameFilter}
          onChangeText={setNameFilter}
          returnKeyType="search"
        />
        <Menu
          visible={typeFilterVisible}
          onDismiss={() => setTypeFilterVisible(false)}
          anchor={
            <TouchableOpacity
              style={dynamicStyles.filterIconContainer}
              onPress={() => setTypeFilterVisible(true)}
            >
              <Icon name="filter" size={em * 1.8} color={isDark ? "#B6E8FF" : "#024B6D"} />
            </TouchableOpacity>
          }
          contentStyle={{ backgroundColor: theme.colors.surfaceVariant, borderRadius: em * 0.5 }}
        >
          {[
            { label: t("all_types", { defaultValue: "All Types" }), value: "" as "" | UserProductType }, // Explicitly type value
            { label: t("food", { defaultValue: "Food" }), value: "food" as UserProductType },
            { label: t("drug", { defaultValue: "Drug" }), value: "drug" as UserProductType }
          ].map((opt) => (
            <Menu.Item
              key={opt.value}
              onPress={() => { setTypeFilter(opt.value); setTypeFilterVisible(false); }}
              title={opt.label} // label is already translated
              titleStyle={{ color: theme.colors.onSurfaceVariant }}
            />
          ))}
        </Menu>
      </View>

      {isLoading && data.length === 0 ? (
         <View style={{ flex: 1, justifyContent: "center", alignItems: "center"}}>
            <ActivityIndicator animating={true} size="large" color={theme.colors.primary} />
         </View>
      ) : (
        <FlatList
          data={data}
          extraData={rerenderListFlag}
          renderItem={renderItem}
          keyExtractor={(item) => item.id + (item.savedAt || Math.random().toString())} // Ensure unique key
          ListEmptyComponent={renderEmptyList}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[theme.colors.primary]} tintColor={theme.colors.primary} />}
          contentContainerStyle={{ paddingHorizontal: em * 0.5, paddingBottom: em * 2, flexGrow: 1 }}
        />
      )}

      <Snackbar
        visible={snackBarVisible && !!itemToUndoDelete}
        duration={5000}
        onDismiss={() => { setSnackbarVisible(false); setItemToUndoDelete(null); }}
        action={{
          label: t("undo", { defaultValue: "Undo" }),
          onPress: handleUndoDelete,
          textColor: theme.colors.primary, // Use direct theme color
        }}
        style={{ backgroundColor: theme.colors.inverseSurface }} // Use direct theme color
      >
        <Text style={{ color: theme.colors.inverseOnSurface }}> 
          {/* Use direct theme color */}
          {t("item_deleted_snackbar", { defaultValue: `${itemToUndoDelete?.name || "Item"} deleted.` })}
        </Text>
      </Snackbar>
    </SafeAreaView>
  );
};
