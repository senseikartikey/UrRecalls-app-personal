import logging
import os
import json
from insert_recall_product import insert_recall_with_products
from GmailExtractModule import ExtractLatestRecallData
from calc_correct_upc import get_corrected_data

logger = logging.getLogger()
logger.setLevel(logging.INFO)

#Uncomment for local logging
ch = logging.StreamHandler()
ch.setLevel(logging.INFO)
logger.addHandler(ch)

def extractLatestRecallData() -> dict | None:
    """
    Extracts the latest recall data from the Gmail account using the GmailExtractModule.
    Returns the extracted data as a dictionary or if failed, returns None.
    """
    return ExtractLatestRecallData()



def insertDatabase(data: dict) -> None:
    data = get_corrected_data(data)
    print(f'inserting data : ({data}) into dynamodb')
    insert_recall_with_products(data)
    return


def lambda_handler(event, context):
    logger.info(f'Env Vars: {json.dumps(dict(**os.environ))}')
    logger.info(f'Event: {json.dumps(event)}')
    logger.info(f'Context: {context}')

    try:
        AIExtractedData = extractLatestRecallData()
        if AIExtractedData is None:
            logger.error("❌ No recall data was extracted.")
            return {
                'statusCode': 200,
                'body': json.dumps({
                    'message': 'No recall data found or AI extraction failed.'
                })
            }
    except Exception as e:
        logger.error(f"AI Extraction failed: {e}")
        return {
            'statusCode': 200,
            'body': json.dumps({
                'message': 'Failed to extract data using AI.'
            })
        }

    insertDatabase(AIExtractedData)
    
    return {
        'statusCode': 200,
        'body': json.dumps({
            'message': 'Successfully Extracted Data'
        })
    }

#print(lambda_handler({}, {}))
