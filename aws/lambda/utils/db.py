import boto3
import os
from dotenv import load_dotenv

load_dotenv()  # This loads from .env file if it exists

dynamodb = boto3.resource("dynamodb", region_name="us-east-1")
RECALLS_TABLE = dynamodb.Table(os.getenv("RECALLS_TABLE"))
PRODUCTS_TABLE = dynamodb.Table(os.getenv("PRODUCTS_TABLE"))
