import requests
import json

# Your API Gateway URL (change this!)
API_URL = "https://o8v3jrcjq3.execute-api.us-east-1.amazonaws.com/Development/user-report?type=submit-user-report"

# Data you want to send
data = {
    "problemDescription": "Expired",
    "problemDate": "04/24/2025",
    "problemCause": "ProductRelated",
    "productPurchaseLocation": "",
    "reportIsAbout": "Cosmetic",
    "productName": "Lays",
    "productExpirationDate": "03/23/2025",
    "patientInitials": "",
    "patientSex": None,
    "patientKnownMedicalConditionsOrAllergies": "",
    "specifications": "Lays",
    "reporterFirstName": "Dhananjay",
    "reporterLastName": "Dubey",
    "reporterEmail": "st@gmail.com",
    "userId": "user_2t0mfG4b5OW8omdBWE8DPGPv4dJ",
    "phoneNumberVerified": "+18624052012",
    "attested": True,
    "submittedAt": "2025-04-25T00:20:31.962Z"
}

# Make the POST request
response = requests.post(
    API_URL,
    headers={"Content-Type": "application/json"},
    data=json.dumps(data)  # Important: Convert dict to JSON string
)

# Print results
print("Status Code:", response.status_code)
print("Response Body:", response.json())
