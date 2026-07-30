import boto3
import uuid
import os
import logging
from dotenv import load_dotenv
import json

# Load environment variables (if using .env locally)
load_dotenv()

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Initialize DynamoDB resource
dynamodb = boto3.resource('dynamodb', region_name='us-east-1')
USER_REPORTS_TABLE = dynamodb.Table(os.getenv("USER_REPORTS_TABLE"))

def insert_user_report(event, context):
    try:
        body = event.get("body")
        if not body:
            return {"statusCode": 400, "body": json.dumps({"error": "Missing request body"})}

        user_data = json.loads(body)

        userId = user_data.get("userId")
        if not userId:
            return {"statusCode": 400, "body": json.dumps({"error": "Missing userId"})}

        user_report_id = f"UR-{uuid.uuid4()}"

        item = {
            "user_report_id": user_report_id,
            "userId": userId,
            "reporterFirstName": user_data.get("reporterFirstName", ""),
            "reporterLastName": user_data.get("reporterLastName", ""),
            "reporterEmail": user_data.get("reporterEmail", ""),
            "phoneNumberVerified": user_data.get("phoneNumberVerified", ""),
            "attested": user_data.get("attested", False),
            "submittedAt": user_data.get("submittedAt"),
            "problemDescription": user_data.get("problemDescription", ""),
            "problemDate": user_data.get("problemDate", ""),
            "problemCause": user_data.get("problemCause", ""),
            "productPurchaseLocation": user_data.get("productPurchaseLocation", ""),
            "reportIsAbout": user_data.get("reportIsAbout", ""),
            "productName": user_data.get("productName", ""),
            "productExpirationDate": user_data.get("productExpirationDate", ""),
            "patientInitials": user_data.get("patientInitials", ""),
            "patientSex": user_data.get("patientSex"),
            "patientKnownMedicalConditionsOrAllergies": user_data.get("patientKnownMedicalConditionsOrAllergies", ""),
            "specifications": user_data.get("specifications", "")
        }

        USER_REPORTS_TABLE.put_item(Item=item)

        return {
            "statusCode": 200,
            "body": json.dumps({"message": "✅ User report inserted successfully.", "user_report_id": user_report_id})
        }

    except Exception as e:
        return {
            "statusCode": 500,
            "body": json.dumps({"error": str(e)})
        }
