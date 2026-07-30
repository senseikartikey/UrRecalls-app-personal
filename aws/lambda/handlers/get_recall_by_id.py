import json
from utils.db import PRODUCTS_TABLE, RECALLS_TABLE

def get_recall_by_id(event, context):
    recall_id = event.get("queryStringParameters", {}).get("recall_id")
    if not recall_id:
        return {"statusCode": 400, "body": json.dumps({"error": "Missing recall_id"})}

    try:
        recall_resp = RECALLS_TABLE.get_item(Key={"recall_id": recall_id})
        recall = recall_resp.get("Item")
        if not recall:
            return {"statusCode": 404, "body": json.dumps({"error": "Recall not found"})}
        return {"statusCode": 200, "body": json.dumps(recall)}
    except Exception as e:
        return {"statusCode": 500, "body": json.dumps({"error": str(e)})}