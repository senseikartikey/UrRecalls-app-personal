import json
from utils.db import PRODUCTS_TABLE

def list_all_products(event, context):
    try:
        response = PRODUCTS_TABLE.scan()
        products = response.get("Items", [])
        return {"statusCode": 200, "body": json.dumps(products)}
    except Exception as e:
        return {"statusCode": 500, "body": json.dumps({"error": str(e)})}