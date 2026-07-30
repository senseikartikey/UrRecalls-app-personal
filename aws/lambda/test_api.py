import sys
import os
import json
import logging

# Add handlers directory to path
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "handlers")))

# Import handler logic
from get_recall_by_upc import get_recall_by_upc
from list_all_products import list_all_products
from get_products_by_recall import get_products_by_recall
from get_recall_by_id import get_recall_by_id
from get_recall_by_upc_list import get_recall_by_upc_list
from add_user_report_data import insert_user_report

logger = logging.getLogger()
logger.setLevel(logging.INFO)

def lambda_handler(event, context):
    logger.info(f"Received event: {json.dumps(event)}")

    query = event.get("queryStringParameters", {})
    action_type = query.get("type")

    if action_type == "by-upc":
        return get_recall_by_upc(event, context)
    
    elif action_type == "by-upc-list":
        return get_recall_by_upc_list(event, context)

    elif action_type == "by-recall_id":
        return get_recall_by_id(event, context)

    elif action_type == "products-by-recall":
        return get_products_by_recall(event, context)

    elif action_type == "list-all":
        return list_all_products(event, context)
    
    elif action_type == "submit-user-report":
        return insert_user_report(event, context)

    else:
        return {
            "statusCode": 400,
            "body": json.dumps({
                "error": "Invalid type parameter. Expected one of: by-upc, by-recall_id, products-by-recall, list-all"
            })
        }
