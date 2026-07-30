import json
from utils.db import PRODUCTS_TABLE, RECALLS_TABLE
import logging

logger = logging.getLogger()
logger.setLevel(logging.INFO)

""" 
Receives list of list of UPCs and returns list of recall information. 
Nested lists are for UPC variations for the same product. 
"""
def get_recall_by_upc_list(event, context):

    upcs = event.get("upcs", [])

    print('upcs', upcs)

    if (('body' in event) and event['body']) and (event['body'] is not None):
        body = json.loads(event['body'])
        try:
            if (body['upcs']) and (body['upcs'] is not None):
                upcs = body['upcs']
        except KeyError:
            print('No upcs')
            return {"statusCode": 400, "body": json.dumps({"error no upcs": str(e)})}

    recall_info = []
    try:
        #item = ['123', '0123, '1231']
        for item in upcs:
            for upc in item: 
                product_resp = PRODUCTS_TABLE.get_item(Key={"UPC": upc})
                product = product_resp.get("Item")
                if product: 
                    logger.info(f'Product found: {product}')
                    break
            if not product:
                recall_info.append({})
                print('produce for', item, 'not found')
                continue

            recall_resp = RECALLS_TABLE.get_item(Key={"recall_id": product["recall_id"]})

            #TODO - figure out what default. {} or [] if nonexistent
            recall = recall_resp.get("Item", {})
            # recall_info.append(dict(recall, **product))
            merged_info = {**recall, **product}
            if "misc" in recall and "misc" in product and isinstance(recall["misc"], dict) and isinstance(product["misc"], dict):
                merged_misc = {**recall["misc"], **product["misc"]}
                merged_info["misc"] = merged_misc

            recall_info.append(merged_info)

        response = {"statusCode": 200, "body": json.dumps({"recall_info": recall_info})}
        print(response)
        return response
    except Exception as e:
        return {"statusCode": 500, "body": json.dumps({"error": str(e)})}
