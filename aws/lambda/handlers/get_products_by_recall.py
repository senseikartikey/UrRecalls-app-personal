import json
from boto3.dynamodb.conditions import Key 
from utils.db import PRODUCTS_TABLE, RECALLS_TABLE

def get_products_by_recall(event, context):
    recall_id = event.get("queryStringParameters", {}).get("recall_id")
    if not recall_id:
        return {"statusCode": 400, "body": json.dumps({"error": "Missing recall_id"})}

    try:
        response = PRODUCTS_TABLE.query(
            IndexName="recall_id-index",
            KeyConditionExpression=Key("recall_id").eq(recall_id)
        )
        products = response.get("Items", [])
        return {"statusCode": 200, "body": json.dumps(products)}
    except Exception as e:
        return {"statusCode": 500, "body": json.dumps({"error": str(e)})}