import os
import json
import logging
import base64
import re
import requests
from typing import List, Dict, Optional, Any

# Required external Libraries for Google API and Webscraping, and Image Processing
from bs4 import BeautifulSoup
from googleapiclient.discovery import build
from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
# from PIL import Image, ImageOps
import io

# Logging Configuration
logging.basicConfig(
    filename='ARES.log',  # Specify the log file name
    level=logging.INFO,      # Set the logging level (e.g., DEBUG, INFO, WARNING, ERROR, CRITICAL)
    filemode='w',          # 'w' to overwrite, 'a' to append
    format='%(asctime)s - %(levelname)s - %(message)s' # Define the log message format
)

logger = logging.getLogger(__name__)

# Scopes for Gmail API
SCOPES = ['https://www.googleapis.com/auth/gmail.modify']
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
if not GEMINI_API_KEY:
    logging.warning("GEMINI_API_KEY environment variable not set.")
    raise ValueError("GEMINI_API_KEY environment variable must be set.")

# Google Gemini API URLs
GEMINI_TEXT_MODEL = "gemini-2.0-flash-lite" # Change Model here
GEMINI_TEXT_URL = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_TEXT_MODEL}:generateContent?key={GEMINI_API_KEY}"
GEMINI_VISION_MODEL = "gemini-2.0-flash-lite" # Change model here
GEMINI_VISION_URL = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_VISION_MODEL}:generateContent?key={GEMINI_API_KEY}"

HEADERS = {"Content-Type": "application/json"}

Prompts_Dictionary = {
    "text_to_data_extractor_v1": """
        Analyze the following FDA recall text and extract the information into a structured JSON format.

        Recall Text:
        ---
        {text}
        ---

        Required JSON Output Format:
        {{
        "recall": {{
            "status": "string | null",
            "reason_for_recall": "string | null",
            "recall_initiation_date": "string (YYYY-MM-DD) | null",
            "manufacturer": {{ "name": "string | null", "address": "string | null", "city": "string | null", "state": "string | null", "country": "string | null" }},
            "distribution_pattern": "string | null",
            "misc": {{}}
        }},
        "products": [
            {{
            "UPC": "string | null", // Digits only
            "product_name": "string | null",
            "size": "string | null",
            "lot_code": ["string"] | null, // Max 15 lot numbers, if there are more than 15 is available, dont confuse with BB (best before data)
            "best_by_date": "string | null", //Product's best before date in YYYY-MM-DD or YYYY-MM format only (if it says A through B, then use B )
            "misc": {{ "allergens": ["string"], "storage_temp": "string | null" }}
            }}
        ]
        }}

        Instructions:
        1. Provide ONLY the JSON object. No explanations or markdown.
        2. Use `null` for missing information.
        3. Extract UPCs accurately (digits only). List the first clear one if multiple apply to one description.
        4. Extract all distinct products. Limit to first 20 products if more.
        5. Limit lot codes to 15 per product if the list is very long.
        """,
    "image_to_data_extractor_v1": """
            Analyze the provided image. Your task is to find a specific product and extract its UPC barcode number.

            Product Description: "{product_name}"

            Instructions:
            0. If the photo is blurry or low quality, do not attempt to extract a UPC.
            1. Look carefully at the image to see if you can identify the product described above.
            2. If you clearly identify the product "{product_name}", check if it has a standard, readable UPC (12-13 digits) or EAN barcode printed on it.
            3. If you find the specific product AND a clear, readable barcode on it: Return ONLY the numerical digits of that barcode. Remove any spaces or hyphens. Only return the digits if you are highly confident (99%+) it belongs to the specified product and is legible.
            4. If you cannot clearly identify the product "{product_name}" in the image, OR if you find the product but it does not have a readable barcode, OR if you are unsure: Return the single word: None

            IMPORTANT: Do not guess or make up a UPC. Return only the digits or the word "None". Do not describe the image or add explanations. If no upc, just return "None".
            """,
    "image_to_data_extractor_v2": """
        The image shows product packaging. Your job is to detect UPC barcodes and associate them with specific product names.

        Products to look for:
        {list_of_products}

        Instructions:
        - For each product, return the UPC if found.
        - Only return numeric UPCs (no spaces/hyphens), 8-14 digits.
        - If the UPC is unclear or not visible, skip that product.
        - Also, if only one product is given as input and 1 barcode in the image, then it must for that product.
        Response format:
        {{
          "product_name_1": "123456789012",
          "product_name_2": "None",
          ...
        }}"""
           }


# --- Helper Functions ---
def call_gemini(url: str, payload: Dict[str, Any], timeout: int = 120) -> Optional[str]:
    """Generic function to send payload to a Gemini API endpoint."""
    logger.debug(f"Calling Gemini URL: {url}")
    try:
        response = requests.post(url, headers=HEADERS, json=payload, timeout=timeout)
        response.raise_for_status() # Check for HTTP errors

        response_data = response.json()
        if not response_data.get('candidates'):
            block_reason = response_data.get('promptFeedback', {}).get('blockReason', 'Unknown safety block')
            logger.error(f"Gemini API blocked the request. Reason: {block_reason}")
            logger.debug(f"Blocked Gemini Response Body: {response.json()}")
            return None # Indicate failure due to safety block

        try:
            # Handle cases where response might not have 'text' (e.g., function calls planned for future)
            if 'parts' not in response_data['candidates'][0]['content']:
                logger.warning(f"Gemini response candidate has no 'parts'. Response: {response_data}")
                return None # Or handle differently, e.g., return ""
            result_text = response_data['candidates'][0]['content']['parts'][0].get('text', '').strip()

        except (KeyError, IndexError, TypeError) as e:
             logger.error(f"Unexpected Gemini response structure: {e}. Response: {response_data}")
             return None # Indicate failure due to unexpected format

        # Clean up markdown code fences if present
        if result_text.startswith("```json"):
            result_text = result_text[len("```json"):].strip()
        elif result_text.startswith("```"):
             result_text = result_text[len("```"):].strip()

        if result_text.endswith("```"):
            result_text = result_text[:-len("```")].strip()

        logger.debug(f"Gemini raw response: {result_text[:100]}...")
        return result_text

    except requests.exceptions.Timeout:
         logger.error(f"[Gemini API Timeout Error] Timeout occurred calling {url}")
         return None
    except requests.exceptions.RequestException as e:
        # Log specific error details if available in response
        error_details = ""
        try:
             error_details = response.json()
        except:
             error_details = response.text
        logger.error(f"[Gemini API Request Error]: {e} - Details: {error_details}")
        return None
    except json.JSONDecodeError as e:
        logger.error(f"[Gemini API Response Error] Invalid JSON in response: {e}. Response text: {response.text}")
        return None
    except Exception as e:
         logger.error(f"[Gemini API Unknown Error]: {e}")
         return None

# --- Gmail Functions (get_credentials, connect_to_gmail, get_or_create_label, move_email, fetch_latest_email_by_label, extract_text_from_email_parts, extract_recall_url_from_text)
def get_credentials() -> Optional[Credentials]:
    """Authenticate with Gmail API using token.json, refresh in-memory only (no disk writes for Lambda)."""
    logger.info("Attempting Gmail authentication...")
    creds = None
    token_file = "token.json"

    if os.path.exists(token_file):
        try:
            creds = Credentials.from_authorized_user_file(token_file, SCOPES)
        except Exception as e:
            logger.error(f"[Auth] Error loading credentials from {token_file}: {e}")
            return None
    else:
        logger.critical(f"[Auth] {token_file} not found. Cannot authenticate.")
        return None

    if creds and creds.expired and creds.refresh_token:
        logger.info("[Auth] Credentials expired, attempting in-memory refresh.")
        try:
            creds.refresh(Request())
            logger.info("[Auth] Token refreshed successfully (not saved to disk).")
        except Exception as e:
            logger.error(f"[Auth] Token refresh failed: {e}")
            return None

    if not creds or not creds.valid:
        logger.critical("[Auth] Invalid credentials after refresh attempt.")
        return None

    logger.info("[Auth] Gmail authentication successful.")
    return creds


def connect_to_gmail() -> Optional[Any]:
    """Connect to Gmail API service."""
    creds = get_credentials()
    if not creds:
        return None
    try:
        service = build("gmail", "v1", credentials=creds)
        logger.info("Successfully connected to Gmail API.")
        return service
    except Exception as e:
        logger.error(f"[Gmail Error] Failed to build Gmail service: {e}")
        return None

def get_or_create_label(service: Any, label_name: str) -> Optional[str]:
    """Get the ID of a Gmail label, creating it if necessary."""
    try:
        labels_response = service.users().labels().list(userId="me").execute()
        labels = labels_response.get("labels", [])
        for label in labels:
            if label["name"].lower() == label_name.lower():
                logger.info(f"Found existing label '{label_name}' (ID: {label['id']})")
                return label["id"]
        logger.info(f"Label '{label_name}' not found, creating it...")
        label_body = {"name": label_name, "labelListVisibility": "labelShow", "messageListVisibility": "show"}
        new_label = service.users().labels().create(userId="me", body=label_body).execute()
        logger.info(f"Created new label '{label_name}' (ID: {new_label['id']})")
        return new_label["id"]
    except Exception as e:
        logger.error(f"[Label Error] Failed to get or create label '{label_name}': {e}")
        return None

def move_email(service: Any, message_id: str, remove_label_id: str, add_label_id: str) -> bool:
    """Moves an email by changing its labels."""
    if not remove_label_id or not add_label_id:
        logger.error(f"Cannot move email {message_id}, missing remove or add label ID.")
        return False
    try:
        logger.info(f"Moving email {message_id}: removing label {remove_label_id}, adding label {add_label_id}")
        modify_body = {"removeLabelIds": [remove_label_id], "addLabelIds": [add_label_id]}
        service.users().messages().modify(userId='me', id=message_id, body=modify_body).execute()
        logger.info(f"Successfully moved email {message_id}.")
        return True
    except Exception as e:
        logger.error(f"[Gmail Error] Failed to move email {message_id}: {e}")
        return False

def fetch_latest_email_by_label(service: Any, label_id: str) -> Optional[Dict[str, Any]]:
    """Fetches the latest email with a specific label."""
    if not label_id:
        logger.error("Cannot fetch email without a valid label ID.")
        return None
    try:
        logger.info(f"Fetching latest email with label ID: {label_id}")
        messages_response = service.users().messages().list(userId="me", labelIds=[label_id], maxResults=1).execute()
        messages = messages_response.get("messages", [])
        if not messages:
            logger.info(f"No emails found with label ID: {label_id}")
            return None
        message_id = messages[0]["id"]
        logger.info(f"Found latest email: {message_id}")
        message = service.users().messages().get(userId="me", id=message_id, format="full").execute()
        headers = message.get("payload", {}).get("headers", [])
        subject = next((h["value"] for h in headers if h["name"].lower() == "subject"), "No Subject")
        email_text_content = extract_text_from_email_parts(message.get("payload", {}))
        recall_url = extract_recall_url_from_text(email_text_content)
        logger.info(f"Email Details: ID={message_id}, Subject='{subject}', Recall URL='{recall_url}'")
        return {"message_id": message_id, "subject": subject, "email_text": email_text_content, "recall_url": recall_url}
    except Exception as e:
        logger.error(f"[Email Fetch Error] Failed fetching email with label {label_id}: {e}", exc_info=True)
        return None

def extract_text_from_email_parts(payload: Dict[str, Any]) -> str:
    """Recursively extracts text content from email parts."""
    text_content = ""
    mime_type = payload.get("mimeType", "")
    body = payload.get("body", {})
    data = body.get("data")
    if "text/plain" in mime_type and data:
        try:
            text_content += base64.urlsafe_b64decode(data).decode('utf-8', errors='replace')
        except Exception as e:
            logger.warning(f"Could not decode base64 text part: {e}")
    elif "text/html" in mime_type and data:
        try:
            html_content = base64.urlsafe_b64decode(data).decode('utf-8', errors='replace')
            soup = BeautifulSoup(html_content, "html.parser")
            # Get text and normalize whitespace
            extracted_text = soup.get_text(separator=" ", strip=True)
            text_content += re.sub(r'\s+', ' ', extracted_text).strip()
        except Exception as e:
            logger.warning(f"Could not parse HTML part: {e}")
    if "parts" in payload:
        for part in payload["parts"]:
            text_content += extract_text_from_email_parts(part)
    return text_content.strip()

def extract_recall_url_from_text(text: str) -> Optional[str]:
    """Extracts the FDA recall URL from email text."""
    if not text: return None
    match = re.search(r"View Full Recall\s*\[\s*(https?://[^\]]+)\s*\]", text, re.IGNORECASE)
    if match:
        return match.group(1).strip()
    match = re.search(r"(https?://www\.fda\.gov/safety/recalls-market-withdrawals-safety-alerts/[^\s\"\'<>]+)", text)
    if match:
        logger.info("Found recall URL using fallback FDA pattern.")
        return match.group(1).strip()
    logger.warning("Could not find recall URL in email text.")
    return None

# --- Web Scraping and Image Processing ---

def scrape_recall_webpage(recall_url: str) -> Optional[Dict[str, Any]]:
    """Scrapes recall webpage for main text and image URLs."""
    logger.info(f"Scraping webpage: {recall_url}")
    if not recall_url:
        logger.error("Cannot scrape without a URL.")
        return None
    try:
        response = requests.get(recall_url, headers={"User-Agent": USER_AGENT}, timeout=20)
        response.raise_for_status()
        soup = BeautifulSoup(response.text, "html.parser")
        main_div = soup.find(attrs={"role": "main"})
        main_text = ""
        if main_div:
            main_text = main_div.get_text(separator=" ", strip=True)
            main_text = re.sub(r'\s+', ' ', main_text).strip()
        else:
            logger.warning(f"Could not find main content div for URL: {recall_url}, falling back to body.")
            body_text = soup.body.get_text(separator=" ", strip=True) if soup.body else ""
            main_text = re.sub(r'\s+', ' ', body_text).strip()[:10000] # Limit fallback length
            if not main_text:
                logger.error(f"Failed to extract any meaningful text from {recall_url}")
                return {"main_text": "", "image_urls": []}
        image_urls = set()
        recall_photos = soup.find("div", id="recall-photos")
        if recall_photos:
            for source in recall_photos.find_all("source"):
                srcset = source.get("srcset", "")
                for item in srcset.split(","):
                    url_size = item.strip().split(" ")
                    if len(url_size) == 2 and "1020w" in url_size[1]:
                        image_url = "https://www.fda.gov" + url_size[0]
                        image_urls.add(image_url)
        logger.info(f"HTML EXTRACTED DATA: 'main_text': {main_text[0:5]}..., 'image_urls': {list(image_urls)} ")
        return {"main_text": main_text, "image_urls": list(image_urls) }
    except requests.exceptions.RequestException as e:
        logger.error(f"[Scraper HTTP Error] for {recall_url}: {e}")
        return None
    except Exception as e:
        logger.error(f"[Scraper Parsing Error] for {recall_url}: {e}", exc_info=True)
        return None


def download_image_as_base64(image_url: str, output_format='jpeg', max_bytes=2_000_000) -> Optional[Dict[str, Any]]:
    try:
        response = requests.get(image_url, headers={"User-Agent": USER_AGENT}, timeout=20, stream=True)
        response.raise_for_status()

        content_type = response.headers.get('Content-Type', '')
        if not content_type.startswith('image/'):
            logger.warning(f"URL did not return an image content type: {image_url} (Type: {content_type})")
            return None

        image_bytes = response.content
        if not image_bytes:
            logger.warning(f"Downloaded empty content from {image_url}")
            return None

        if len(image_bytes) > max_bytes:
            logger.warning(f"Image too large ({len(image_bytes)} bytes), skipping resize since Pillow is removed")
            

        encoded = base64.b64encode(image_bytes).decode("utf-8")
        mime_type = content_type or f"image/{output_format.lower()}"

        logger.info(f"Successfully processed image: {image_url}")
        return {"mime_type": mime_type, "data": encoded}

    except requests.exceptions.Timeout:
        logger.error(f"[Image Download Error] Timeout downloading {image_url}")
        return None
    except requests.exceptions.RequestException as e:
        logger.error(f"[Image Download Error] Failed {image_url}: {e}")
        return None
    except Exception as e:
        logger.error(f"[Image Download/Processing Error] Unexpected error for {image_url}: {e}")
        return None
    
# def download_image_as_base64(image_url: str, max_size=(720, 720), output_format='JPEG', quality=85) -> Optional[Dict[str, Any]]:
#     """Downloads, preprocesses, and base64 encodes an image."""
#     logger.debug(f"Attempting download and processing for: {image_url}")
#     try:
#         response = requests.get(image_url, headers={"User-Agent": USER_AGENT}, timeout=20, stream=True)
#         response.raise_for_status()
#         content_type = response.headers.get('Content-Type')
#         if not content_type or not content_type.startswith('image/'):
#             logger.warning(f"URL did not return an image content type: {image_url} (Type: {content_type})")
#             return None
#         original_image_bytes = response.content
#         if not original_image_bytes:
#              logger.warning(f"Downloaded empty content from {image_url}")
#              return None
#         logger.debug(f"Downloaded {len(original_image_bytes)} bytes. Processing...")
#         try:
#             with Image.open(io.BytesIO(original_image_bytes)) as img:
#                 img_processed = img.convert('L')
#                 img_processed = ImageOps.autocontrast(img_processed)
#                 img_processed.thumbnail(max_size, Image.Resampling.LANCZOS)
#                 output_buffer = io.BytesIO()
#                 # Ensure format consistency
#                 save_format = output_format.upper()
#                 if save_format not in ['JPEG', 'PNG', 'WEBP']:
#                      logger.warning(f"Unsupported output format '{output_format}', defaulting to JPEG.")
#                      save_format = 'JPEG'
#                 img_processed.save(output_buffer, format=save_format, quality=quality if save_format == 'JPEG' else None)
#                 processed_bytes = output_buffer.getvalue()
#                 logger.debug(f"Processed image as {save_format}. Size: {len(processed_bytes)} bytes.")
#         except Image.UnidentifiedImageError:
#              logger.error(f"[Image Error] Pillow could not identify image from {image_url}.")
#              return None
#         except Exception as img_err:
#             logger.error(f"[Image Error] Pillow failed for {image_url}: {img_err}")
#             return None
#         base64_image = base64.b64encode(processed_bytes).decode('utf-8')
#         mime_type = f'image/{save_format.lower()}'
#         logger.info(f"Successfully processed image: {image_url}")
#         return {"mime_type": mime_type, "data": base64_image}
#     except requests.exceptions.Timeout:
#          logger.error(f"[Image Download Error] Timeout downloading {image_url}")
#          return None
#     except requests.exceptions.RequestException as e:
#         logger.error(f"[Image Download Error] Failed {image_url}: {e}")
#         return None
#     except Exception as e:
#         logger.error(f"[Image Download/Processing Error] Unexpected error for {image_url}: {e}")
#         return None

# --- AI Data Extraction Functions ---

def extract_structured_data(main_text: str, prompt_name: str) -> Optional[Dict[str, Any]]:
    """Uses Gemini Text Model to extract structured recall information based on selected prompt."""
    if not main_text:
        logger.warning("Cannot extract data from empty text.")
        return None

    prompt = Prompts_Dictionary.get(prompt_name, "")
    if not prompt:
        logger.error(f"Prompt '{prompt_name}' not found.")
        return None
    
    prompt = prompt.format(text=main_text)

    response_mime_type = "application/json"
    
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "maxOutputTokens": 8192,
            "temperature": 0.1,
            "responseMimeType": response_mime_type,
        }
    }
    logger.info(f"Requesting structured data extraction (type: {prompt_name})...")
    api_response = call_gemini(GEMINI_TEXT_URL, payload)
    if not api_response:
        logger.error("No valid response received from text model for data extraction.")
        return None
    
    else: 
        try:
            extracted_data = json.loads(api_response)
            logger.info("Successfully parsed structured data (JSON) from text model.")
            # Basic validation
            if isinstance(extracted_data, dict) and "recall" in extracted_data and isinstance(extracted_data.get("products"), list):
                 # Ensure all products are dicts (handle potential non-dict items)
                 extracted_data["products"] = [p for p in extracted_data["products"] if isinstance(p, dict)]
                 return extracted_data
            else:
                 logger.error(f"Parsed JSON lacks expected structure (recall/products list). Got: {api_response[:200]}...")
                 return None
        except json.JSONDecodeError as e:
            logger.error(f"Failed to decode JSON response: {e}. Response: {api_response[:500]}")
            return None


def extract_multiple_upcs_from_images(image_urls: List[str], missing_products: List[str], prompt_version: str = "image_to_data_extractor_v2") -> Dict[str, str]:
    """
    For a list of product names, scan each image one-by-one to extract UPCs.
    Stop early if all UPCs are found.
    Returns a dict: {product_name: upc}
    """
    found_upcs = {}
    remaining_products = set(p for p in missing_products if p)

    if not image_urls or not remaining_products:
        return found_upcs

    for img_url in image_urls:
        logger.info(f"Processing image for UPC scan: {img_url}")
        img_data = download_image_as_base64(img_url)
        if not img_data:
            logger.warning(f"Skipping bad image: {img_url}")
            continue

        prompt = Prompts_Dictionary.get(prompt_version, "")
        if not prompt:
            logger.error(f"Prompt '{prompt_version}' not found.")
            break
        prompt = prompt.format(list_of_products = json.dumps(list(remaining_products), indent=2))
    
        payload = {
            "contents": [{"parts": [{"text": prompt}, {"inline_data": img_data}]}],
            "generationConfig": {
                "temperature": 0.1,
                "maxOutputTokens": 300,
            }
        }

        response = call_gemini(GEMINI_VISION_URL, payload)
        if not response:
            logger.warning("No response from Gemini.")
            continue

        try:  
            response_data = json.loads(response)
        except Exception as e:
            logger.warning(f"Failed to parse response JSON: {e} → {response}")
            continue

        for prod, upc in response_data.items():
            if prod in remaining_products:
                if isinstance(upc, str) and re.fullmatch(r"\d{8,14}", upc):
                    found_upcs[prod] = upc
                    remaining_products.remove(prod)
                    logger.info(f"Found UPC for '{prod}': {upc}")
                else:
                    logger.info(f"No UPC found for '{prod}' in this image.")

        if not remaining_products:
            logger.info("All UPCs found, stopping image scan early.")
            break

    return found_upcs


def ExtractLatestRecallData() -> dict | None:
    recall_label_name = "Recalls"
    # done_label_name = "Recalls_Processed"
    # error_label_name = "Recalls_Error"
    done_label_name = "Recalls"
    error_label_name = "Recalls"
    text_ARIES_prompt_name = "text_to_data_extractor_v1" 
    image_ARIES_prompt_name = "image_to_data_extractor_v2"

    logger.info("--- Starting Gmail Recall Processing ---")
    
    # 1. Connect to Gmail
    service = connect_to_gmail()
    if not service:
        logger.critical("Could not establish Gmail service. Exiting.")
        return None

    # 2. Get Label IDs
    recall_label_id = get_or_create_label(service, recall_label_name)
    done_label_id = get_or_create_label(service, done_label_name)
    error_label_id = get_or_create_label(service, error_label_name)
    if not recall_label_id or not done_label_id or not error_label_id:
        logger.critical("Failed to get or create necessary Gmail labels. Exiting.")
        return None

    # 3. Fetch Latest Email
    email_info = fetch_latest_email_by_label(service, recall_label_id)
    if not email_info:
        logger.info("No new recall emails found.")
        return None

    message_id = email_info["message_id"]
    email_subject = email_info["subject"]
    recall_url = email_info["recall_url"]
    final_data = {
        "source_email_subject": email_info["subject"],
        }
    success = False

    # 4. Check URL
    if not recall_url:
        logger.error(f"Email {message_id} missing recall URL. Moving to error.")
        final_data["processing_error"] = "Missing recall URL in email text"
        move_email(service, message_id, recall_label_id, error_label_id)
        return None

    # 5. Scrape Webpage
    scraped_content = scrape_recall_webpage(recall_url)
    if not scraped_content or not scraped_content.get("main_text"):
        logger.error(f"Failed scraping {recall_url}. Moving email {message_id} to error.")
        final_data["processing_error"] = f"Failed to scrape data from URL: {recall_url}"
        move_email(service, message_id, recall_label_id, error_label_id)
        return None


    
    # 6. Extract Data (Text)
   

    recall_raw_text = f"{scraped_content["main_text"]}, Also, the product Headline was: ({email_subject})" # Helping Text give more context
    structured_data = extract_structured_data(main_text=recall_raw_text, prompt_name= text_ARIES_prompt_name)

    if not structured_data or not isinstance(structured_data.get("products"), list):
        logger.error(f"Failed AI text extraction or invalid product structure for {recall_url}. Moving email {message_id} to error.")
        final_data["processing_error"] = f"AI text model failed or returned invalid data structure (prompt_key: {text_ARIES_prompt_name})"
        # Ensure structured_data exists for saving, even if empty/partial
        final_data["extracted_data"] = structured_data if structured_data else {"recall": None, "products": []}
        move_email(service, message_id, recall_label_id, error_label_id)
        return None

    image_urls = scraped_content.get("image_urls", [])
    products = structured_data.get("products", [])
    products_missing_upcs = [p.get("product_name") for p in products if not p.get("UPC")]

    # Batch UPC detection for Image to Text
    upc_map = extract_multiple_upcs_from_images(image_urls, products_missing_upcs, prompt_version=image_ARIES_prompt_name)

    # Apply found UPCs
    for product in products:
        pname = product.get("product_name")
        if not product.get("UPC") and pname in upc_map:
            product["UPC"] = upc_map[pname]
            product.setdefault("misc", {})["upc_source"] = "batch_image_scan"

    recall = structured_data.get("recall", {})

    
    final_output = {
        "source_email_subject": email_subject,
        "source_recall_url": recall_url,
        "source_img_urls": image_urls,
        "recall_status": recall.get("status"),
        "reason_for_recall": recall.get("reason_for_recall"),
        "recall_initiation_date": recall.get("recall_initiation_date"),
        "manufacturer": recall.get("manufacturer", {
            "name": None, "address": None, "city": None, "state": None, "country": None
        }),
        "distribution_pattern": recall.get("distribution_pattern"),
        "misc": recall.get("misc", {}),
        "products": structured_data.get("products", [])
    }

    success = True
    
    # 9. Move Email Based on Success
    if success:
        if done_label_name != recall_label_name:
            logger.info(f"Processing successful for email {message_id}. Moving to '{done_label_name}'.")
            move_email(service, message_id, recall_label_id, done_label_id)
    else:
        logger.error(f"Processing failed for email {message_id}. Moving to '{error_label_name}'.")
        move_email(service, message_id, recall_label_id, error_label_id)

    # 10. Return final output
    logger.info(f"Final output for email {message_id} prepared.")
    return final_output

