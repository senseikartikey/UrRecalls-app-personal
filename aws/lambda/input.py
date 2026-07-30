from handlers.add_user_report_data import insert_user_report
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
  "reporterFirstName": "Shrey",
  "reporterLastName": "Trivedi",
  "reporterEmail": "st@gmail.com",
  "userId": "user_2t0mfG4b5OW8omdBWE8DPGPv4dG",
  "phoneNumberVerified": "+18624052012",
  "attested": True,
  "submittedAt": "2025-04-25T00:20:31.962Z"
}

insert_user_report(data)