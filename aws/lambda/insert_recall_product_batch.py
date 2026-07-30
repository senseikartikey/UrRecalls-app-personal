import boto3
import os
import logging
import uuid
import json
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Initialize DynamoDB tables
dynamodb = boto3.resource('dynamodb', region_name='us-east-1')
RECALLS_TABLE = dynamodb.Table(os.getenv("RECALLS_TABLE"))
PRODUCTS_TABLE = dynamodb.Table(os.getenv("PRODUCTS_TABLE"))

def insert_recall_with_products_batch(data_list):
    if isinstance(data_list, str):
        try:
            data_list = json.loads(data_list)
        except json.JSONDecodeError as e:
            logger.error(f"Invalid JSON string: {e}")
            return

    if not isinstance(data_list, list):
        logger.error("Expected a list of recall entries.")
        return

    for recall_data in data_list:
        try:
            # Generate or assign a recall_id
            recall_id = recall_data.get("recall_id") or f"R-{uuid.uuid4()}"
            logger.info(f"Processing recall: {recall_id}")

            # Insert Recall Record
            recall_item = {
                "recall_id": recall_id,
                "status": recall_data.get("recall_status", "Unknown"),
                "reason_for_recall": recall_data.get("reason_for_recall", "Unknown"),
                "recall_initiation_date": recall_data.get("recall_initiation_date", "Unknown"),
                "manufacturer": recall_data.get("manufacturer", {}),
                "distribution_pattern": recall_data.get("distribution_pattern", ""),
                "misc": {
                    "source_url": recall_data.get("source_recall_url"),
                    "source_email_subject": recall_data.get("source_email_subject"),
                    "images": recall_data.get("source_img_urls", []),
                    **recall_data.get("misc", {})
                }
            }

            RECALLS_TABLE.put_item(Item=recall_item)
            logger.info(f"✅ Recall inserted: {recall_id}")

            # Insert Products
            for product in recall_data.get("products", []):
                upc = product.get("UPC") or f"UPC-{uuid.uuid4()}"
                product_item = {
                    "UPC": upc,
                    "recall_id": recall_id,
                    "product_name": product.get("product_name", "Unknown"),
                    "size": product.get("size", "Unknown"),
                    "lot_code": product.get("lot_code", []),
                    "best_by_date": product.get("best_by_date"),
                    "misc": product.get("misc", {})
                }

                PRODUCTS_TABLE.put_item(Item=product_item)
                logger.info(f"✅ Product inserted: {upc}")

        except Exception as e:
            logger.error(f"❌ Failed to insert recall or product: {e}")
