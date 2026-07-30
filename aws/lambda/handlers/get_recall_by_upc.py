import json
from utils.db import PRODUCTS_TABLE, RECALLS_TABLE

def get_recall_by_upc(event, context):
    upc = event.get("queryStringParameters", {}).get("upc")
    if not upc:
        return {"statusCode": 400, "body": json.dumps({"error": "Missing UPC"})}

    try:
        product_resp = PRODUCTS_TABLE.get_item(Key={"UPC": upc})
        product = product_resp.get("Item")
        if not product:
            return {"statusCode": 404, "body": json.dumps({"error": "Product not found"})}

        recall_resp = RECALLS_TABLE.get_item(Key={"recall_id": product["recall_id"]})
        recall = recall_resp.get("Item", {})
        return {"statusCode": 200, "body": json.dumps({"product": product, "recall": recall})}
    except Exception as e:
        return {"statusCode": 500, "body": json.dumps({"error": str(e)})}
