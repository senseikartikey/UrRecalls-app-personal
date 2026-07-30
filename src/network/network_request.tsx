import { error, global, info, log, warn, GlobalType } from "~/utility/utility"; // Assuming GlobalType is exported from utility
import { Clerk } from "@clerk/clerk-expo"; // Import Clerk

// ============== EXISTING SIFTER/RECALL CONSTANTS AND TYPES ==============
const token_get_url = `https://apidev.sifter.network/connect/v1.1/token`;
const token_refresh_url = `https://apidev.sifter.network/connect/v1.1/token/refresh`;
const product_search_url = `https://apidev.sifter.network/connect/v1.1/products/search`;
const product_recall_search_url = `http://44.206.244.120:5000/allProductsRecallInfo`;

export const food_count_per_search = 10;

export type TokenResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
};

export type SifterSearchType = {
  Pinfo: any;
  Type: string;
};

export type ProductRecallInfos = {
  name: string;
  upc: string[];
};

// ============== NEW TYPES FOR USER-SPECIFIC SAVED PRODUCTS ==============
export type UserProductType = 'food' | 'drug';

// Interface for the data structure when saving a product to your backend
export interface SaveUserProductPayload {
  user_id: string;
  type: UserProductType;
  product_id: string;    // Original product ID (e.g., UPC for food, NDC for drug)
  name: string;
  upc?: string;           // Often same as product_id for food
  image_url?: string;
  recall_data?: any[];    // As per backend example
  timestamp: string;      // Client-generated timestamp, as per backend example
  description?: string;   // Optional: if your frontend collects this
  brand?: string;         // Optional: if your frontend collects this
}

// Interface for the structure of a saved product item retrieved from your backend
export interface UserSavedProduct extends SaveUserProductPayload {
  // Potentially add other fields if the backend returns more, e.g., a backend-specific ID or creation date
}

// ============== NEW CONSTANTS FOR USER-SPECIFIC SAVED PRODUCTS API ==============
const USER_PRODUCTS_API_BASE_URL = "https://o8v3jrcjq3.execute-api.us-east-1.amazonaws.com/Development";

// ============== CLERK AUTHENTICATION HELPERS ==============
/**
 * Retrieves the current Clerk User ID.
 * Uses the imported Clerk object directly.
 * @returns {Promise<string>} The user's Clerk ID.
 * @throws {Error} If the user is not signed in or Clerk instance is not properly initialized/available.
 */
async function getClerkCurrentUserId(): Promise<string> {
  // The imported `Clerk` object from `@clerk/clerk-expo` should provide access
  // to the current user state after initialization.
  if (!Clerk || !Clerk.user || !Clerk.user.id) {
    warn("getClerkCurrentUserId: Clerk user or user ID is unavailable. Ensure Clerk is initialized and user is signed in.");
    throw new Error("User not authenticated or user ID missing.");
  }
  return Clerk.user.id;
}

/**
 * Retrieves Clerk JWT for Authorization header.
 * Uses the imported Clerk object directly.
 * @returns {Promise<HeadersInit>} Headers object with Authorization token and Content-Type.
 * @throws {Error} If the user is not signed in, session is unavailable, or token cannot be retrieved.
 */
async function getClerkAuthHeaders(): Promise<HeadersInit> {
  if (!Clerk || !Clerk.session) {
    warn("getClerkAuthHeaders: Clerk session is unavailable. Ensure Clerk is initialized and user is signed in.");
    throw new Error("User not authenticated: No active session.");
  }

  try {
    // getToken is an async method on the session object
    const token = await Clerk.session.getToken();
    if (!token) {
      warn("getClerkAuthHeaders: Failed to retrieve session token.");
      throw new Error("User not authenticated: Could not retrieve session token.");
    }
    return {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    };
  } catch (e: any) {
    error("getClerkAuthHeaders: Error while trying to get session token.", e);
    throw new Error(`Authentication error: ${e.message || "Failed to get session token"}`);
  }
}


// ============== NEW API FUNCTIONS FOR USER-SPECIFIC SAVED PRODUCTS ==============

/**
 * Fetches all products saved by a specific user.
 * Corresponds to: GET /user-product?type=get-user-product&user_id={user_id}
 */
export async function fetchUserSavedProductsAPI(): Promise<UserSavedProduct[]> {
  const userId = await getClerkCurrentUserId(); // Will throw if user ID is not available
  // const authHeaders = await getClerkAuthHeaders(); // Use if your GET endpoint requires Clerk JWT

  const url = `${USER_PRODUCTS_API_BASE_URL}/user-product?type=get-user-product&user_id=${encodeURIComponent(userId)}`;
  log(`Fetching user saved products from: ${url}`);

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        // The backend example for GET did not show an Authorization header.
        // If your backend *does* require it (which is good practice), uncomment the line for authHeaders
        // and pass `...authHeaders` here.
        "Content-Type": "application/json",
        // ...authHeaders // Example: Add this if GET endpoint is protected by Clerk JWT
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      error(`fetchUserSavedProductsAPI: Failed to fetch. Status: ${response.status}. Body: ${errorText}`);
      throw new Error(`Failed to fetch saved products: ${response.statusText} (${response.status})`);
    }
    const data = await response.json();
    info("fetchUserSavedProductsAPI: Successfully fetched products.", data);
    return (data.products || data) as UserSavedProduct[];
  } catch (e: any) {
    error("fetchUserSavedProductsAPI: Exception during fetch.", e);
    throw e;
  }
}

/**
 * Saves a product for a user.
 * Corresponds to: POST /user-product?type=save-user-product
 */
export async function saveUserProductAPI(productData: Omit<SaveUserProductPayload, 'user_id' | 'timestamp'> & { timestamp?: string }): Promise<UserSavedProduct> {
  const userId = await getClerkCurrentUserId();
  // const authHeaders = await getClerkAuthHeaders(); // Use if POST requires Clerk JWT

  const payloadWithUserId: SaveUserProductPayload = {
    ...productData,
    user_id: userId,
    timestamp: productData.timestamp || new Date().toISOString(),
  };

  const url = `${USER_PRODUCTS_API_BASE_URL}/user-product?type=save-user-product`;
  log(`Saving user product to: ${url} with payload:`, JSON.stringify(payloadWithUserId));

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // ...authHeaders // Example: Add this if POST endpoint is protected
      },
      body: JSON.stringify(payloadWithUserId),
    });

    if (!response.ok) {
      const errorText = await response.text();
      error(`saveUserProductAPI: Failed to save. Status: ${response.status}. Body: ${errorText}`);
      throw new Error(`Failed to save product: ${response.statusText} (${response.status})`);
    }
    const savedProduct = await response.json();
    info("saveUserProductAPI: Successfully saved product.", savedProduct);
    return savedProduct as UserSavedProduct;
  } catch (e: any) {
    error("saveUserProductAPI: Exception during save.", e);
    throw e;
  }
}

/**
 * Deletes a specific saved product for a user.
 * Corresponds to: DELETE /user/{user_id}/product/{product_id}?type=delete-user-product
 */
export async function deleteUserProductAPI(productId: string): Promise<void> {
  const userId = await getClerkCurrentUserId();
  // const authHeaders = await getClerkAuthHeaders(); // Use if DELETE requires Clerk JWT

  const url = `${USER_PRODUCTS_API_BASE_URL}/user/${encodeURIComponent(userId)}/product/${encodeURIComponent(productId)}?type=delete-user-product`;
  log(`Deleting user product from: ${url}`);

  try {
    const response = await fetch(url, {
      method: "DELETE",
      headers: {
        // ...authHeaders // Example: Add this if DELETE endpoint is protected
      },
    });

    if (!response.ok && response.status !== 204) {
      const errorText = await response.text();
      error(`deleteUserProductAPI: Failed to delete. Status: ${response.status}. Body: ${errorText}`);
      throw new Error(`Failed to delete product: ${response.statusText} (${response.status})`);
    }
    info(`deleteUserProductAPI: Successfully deleted product ${productId} for user ${userId}. Status: ${response.status}`);
  } catch (e: any) {
    error("deleteUserProductAPI: Exception during delete.", e);
    throw e;
  }
}


// ============== EXISTING SIFTER/RECALL FUNCTIONS (UNCHANGED) ==============

/**
 * Updates the global variable with the access token. Returns true on a success and false otherwise.
 */
export async function get_sifter_token(): Promise<boolean> {
  let success: boolean = false;

  let expiresInTime: number | undefined;
  if (global.expires_in instanceof Date) {
    expiresInTime = global.expires_in.getTime();
  } else if (typeof global.expires_in === 'number') {
    expiresInTime = global.expires_in;
  }


  if (
    expiresInTime != undefined &&
    expiresInTime - Date.now() > 60000 // 60 seconds in milliseconds
  ) {
    info(
      `Sifter token has not expired yet. Will expire in ${
        (expiresInTime - Date.now()) / 1000
      } seconds`
    );
    return true;
  }

  if (global.refresh_token) {
    success = await refresh_token()
      .then((token_response) => {
        global.token = token_response.access_token;
        global.refresh_token = token_response.refresh_token;
        global.expires_in = new Date( 
          Date.now() + token_response.expires_in * 1000
        );
        log("Sifter token refreshed. Expires in", (global.expires_in.getTime() - Date.now()) / 1000, "seconds");
        return true;
      })
      .catch((e) => {
        error("Sifter token refresh failed:", e);
        return false;
      });
    if (success) return true;
  }

  return await access_token()
    .then((token_response) => {
      global.token = token_response.access_token;
      global.refresh_token = token_response.refresh_token;
      global.expires_in = new Date( 
        Date.now() + token_response.expires_in * 1000
      );
      log(
        "New Sifter token obtained. Expires in",
        ((global.expires_in as Date).getTime() - Date.now()) / 1000,
        "seconds"
      );
      return true;
    })
    .catch((e) => {
      error("Getting new Sifter access token failed:", e);
      return false;
    });
}

function access_token(): Promise<TokenResponse> {
  const options = {
    method: "GET",
    headers: {
      Accept: "application/json",
      "x-api-key":
        "5yuLmXk4hQu6fvJSnxcn5vEAJid7rkh2Cf4kRWMyYzbir2QAuqXbdNjMY73T58QN",
    },
  };
  return fetch(token_get_url, options)
    .then((response) => {
      if (response.status == 200) return response.json();
      else {
        error("Status code:", response.status, response.statusText);
        throw new Error("Failed to fetch token: " + response.statusText);
      }
    })
    .then((data) => {
      info("Retrieved new access token. Expiring in", data.expires_in);
      return {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_in: data.expires_in,
      } as TokenResponse;
    });
}

function refresh_token(): Promise<TokenResponse> {
  if (!global.refresh_token) {
      warn("refresh_token called but no global.refresh_token exists.");
      return Promise.reject(new Error("No refresh token available."));
  }
  const options = {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      refresh_token: global.refresh_token,
    }),
  };

  return fetch(token_refresh_url, options)
    .then((response) => {
      if (response.status == 200) return response.json();
      else {
        error("Status code:", response.status, response.statusText);
        throw new Error("Failed to fetch token: " + response.statusText);
      }
    })
    .then((data) => {
      info("Refreshing access token. Expiring in", data.expires_in);
      return {
        access_token: data.access_token,
        refresh_token: data.refresh_token,
        expires_in: data.expires_in,
      } as TokenResponse;
    });
}

export async function SifterSearch(
  search_term: string,
  searchType: "query" | "upc",
  page_number: number
): Promise<SifterSearchType> {
  const tokenAvailable = await get_sifter_token();
  if (!tokenAvailable || !global.token) {
      error("SifterSearch Error: Sifter token not available.");
      throw new Error("Sifter token not available.");
  }

  let result: SifterSearchType;
  let response_status: number;
  let options;

  log("Sifter_Search:", search_term, searchType, page_number);
  if (searchType === "query") {
    options = {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authorization: "Bearer " + global.token,
      },
      body: JSON.stringify({
        diet_must_match: "none",
        fields: [
          "item_type", "brand", "ingredient_text", "id",
          "name", "primary_image", "upc",
        ],
        page: page_number, size: food_count_per_search,
        zipcode: null, q: search_term,
      }),
    };
  }
  else {
    options = {
      method: "POST",
      headers: {
        Accept: "application/json", "Content-Type": "application/json",
        Authorization: "Bearer " + global.token,
      },
      body: JSON.stringify({
        fields: [
          "item_type", "brand", "ingredient_text", "id",
          "name", "primary_image", "upc",
        ],
        refinements: [{ value: [search_term], name: "upc", op: "_in" }],
      }),
    };
  }

  const response = await fetch(product_search_url, options);
  response_status = response.status;

  if (!response.ok) { 
      const errorBody = await response.text();
      error(`SifterSearch: Request failed. Status: ${response_status}. Body: ${errorBody}`);
      throw Error(`SifterSearch failed: ${response.statusText} (${response_status})`);
  }

  const responseData = await response.json();
  result = { Pinfo: responseData.results, Type: "rfoods" };

  switch (response_status) {
    case 400: throw Error("Invalid request.");
    case 404: throw Error("Resource not found.");
    case 500: throw Error("API server is down.");
  }
  return result;
}

export async function get_recall_status(
  product_recall_infos: ProductRecallInfos[]
): Promise<any[] | undefined> {

  log("ProdcutDE", JSON.stringify(product_recall_infos))
  const requestOptions: RequestInit = {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(product_recall_infos),
  };

  const requestOptionsInternalAPI: RequestInit = {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({"upcs": product_recall_infos.map(info => info.upc).flat().filter(Boolean)}),
  }

  let tempApiResults: any[] | undefined; 
  try {
      const tempResponse = await fetch('https://cn6fxcgofmpwk7c4dzkyhfq54y0btynx.lambda-url.us-east-1.on.aws/?type=by-upc-list', requestOptionsInternalAPI);
      if (tempResponse.ok) {
        const data = await tempResponse.json();
        if(data.recall_info && Array.isArray(data.recall_info)) { 
          if(data.recall_info.length == 0) {
            warn("Internal API returned empty recall_info array:", data);
          }
          tempApiResults = data.recall_info.map((obj: Object) =>
            Object.keys(obj).length === 0 ? [] : [obj, 1]
          );
        } else {
            warn("Internal API recall_info is not an array or missing:", data);
            tempApiResults = product_recall_infos.map(() => []); 
        }
      } else {
        error("Internal API POST request failed", tempResponse.status, await tempResponse.text());
        tempApiResults = product_recall_infos.map(() => []); 
      }
  } catch (e) {
      error("Error fetching from internal recall API:", e);
      tempApiResults = product_recall_infos.map(() => []); 
  }

  let originalOutput: any[] | undefined; 
  try {
      const originalResponse = await fetch(product_recall_search_url, requestOptions);
      log("Original recall API Response status:", originalResponse.status);
      if (originalResponse.ok) {
        const data = await originalResponse.json();
        if(data.data && Array.isArray(data.data)) { 
            if(data.data.length == 0) {
                warn("Original recall API returned empty data array:", data);
            }
            originalOutput = data.data;
        } else {
            warn("Original recall API data.data is not an array or missing:", data);
            originalOutput = product_recall_infos.map(() => []); 
        }
      } else {
        error("Original recall API POST request failed", originalResponse.status, await originalResponse.text());
        originalOutput = product_recall_infos.map(() => []); 
      }
  } catch (e) {
      error("Error fetching from original recall API:", e);
      originalOutput = product_recall_infos.map(() => []); 
  }

  originalOutput = originalOutput || product_recall_infos.map(() => []); 
  tempApiResults = tempApiResults || product_recall_infos.map(() => []); 

  log("Final Temp (before merge):", JSON.stringify( tempApiResults, null, 3));
  log("Original Output (before merge):", JSON.stringify(originalOutput, null, 3));

  if (originalOutput.length !== product_recall_infos.length) {
      const placeholderArray = Array(product_recall_infos.length).fill(null).map(() => []);
      originalOutput.forEach((item, index) => {
          if (index < placeholderArray.length) placeholderArray[index] = item;
      });
      originalOutput = placeholderArray;
  }

  tempApiResults.forEach((row, i) => {
    if (row && row.length > 0 && originalOutput && originalOutput[i]) {
      if (!originalOutput[i][0]) { 
          originalOutput[i][0] = {}; 
      }
      if (typeof originalOutput[i][0] === 'object' && originalOutput[i][0] !== null) {
          originalOutput[i][0]["otherOutput"] = row[0];
      } else {
          warn(`Cannot set 'otherOutput' on non-object at originalOutput[${i}][0]`);
      }
    }
  });
  log("Final output (after merge):", JSON.stringify(originalOutput, null, 2));
  return originalOutput;
}

export async function drug_search(product_name: string): Promise<any[]> {
  const urls = [
    `https://api.fda.gov/drug/enforcement.json?search=status:%22Ongoing%22+AND+openfda.product_ndc:%22${encodeURIComponent(product_name)}%22&limit=1000`,
    `https://api.fda.gov/drug/enforcement.json?search=status:%22Ongoing%22+AND+openfda.package_ndc:%22${encodeURIComponent(product_name)}%22&limit=1000`,
    `https://api.fda.gov/drug/enforcement.json?search=status:%22Ongoing%22+AND+product_description:%22${encodeURIComponent(product_name)}%22&limit=1000`,
    `https://api.fda.gov/drug/enforcement.json?search=status:%22Ongoing%22+AND+openfda.generic_name:%22${encodeURIComponent(product_name)}%22&limit=1000`,
    `https://api.fda.gov/drug/enforcement.json?search=status:%22Ongoing%22+AND+openfda.substance_name:%22${encodeURIComponent(product_name)}%22&limit=1000`,
  ];
  for (const url of urls) {
    try {
        const response = await fetch(url);
        log(url ,"'sresponse status:", response.status);
        if (!response.ok) {
          if (response.status === 404) { 
              log(`No results found at ${url} (404)`);
          } else {
              warn(`Request to ${url} failed with status: ${response.status}`);
          }
          continue;
        }
        const data = await response.json();
        log("Received data from FDA API:", data);
        if (data.results && data.results.length > 0) {
          return data.results;
        }
    } catch (e) {
        error(`Exception during fetch from ${url}:`, e);
    }
  }
  log(`No drug recall data found for "${product_name}" after trying all URLs.`);
  return [];
}

export async function SifterSearchByID(id: string): Promise<SifterSearchType> {
  const api_url = `https://apidev.sifter.network/connect/v1.1/products?id=${id}&fields=`; 
  const tokenAvailable = await get_sifter_token();
  if (!tokenAvailable || !global.token) {
      error("SifterSearchByID Error: No Sifter token available.");
      return { Pinfo: {}, Type: "rfoods" }; 
  }
  const options = {
    method: "GET",
    headers: { Accept: "application/json", Authorization: "Bearer " + global.token },
  };
  try {
    const response = await fetch(api_url, options);
    if (!response.ok){
      error(`SifterSearchByID Error: Failed to fetch data. Status: ${response.status} ${response.statusText}`);
      throw new Error("Failed to fetch data: " + response.statusText);
    }
    const data = await response.json();
    if (data.results && data.results.length > 0) {
      return { Pinfo: data.results[0], Type: "rfoods" };
    } else {
      warn(`SifterSearchByID: No results found for ID ${id}`);
      return { Pinfo: {}, Type: "rfoods" };
    }
  } catch (e) {
    error("SifterSearchByID Exception:", e);
    return { Pinfo: {}, Type: "rfoods" };
  }
}
