# Creating and Modifying Lambda Functions on AWS

## Creating New Lambda Function
1. Install packages in `aws/lambda`: `pip3 install --target package/ -r requirements.txt`
1. Zip packages in `aws/lambda/package/`: `zip -r  ../package.zip .`
2. Add handler to zip in `aws/lambda`: `zip package.zip EmailIngestionLambdaHandler.py`
3. Deploy lambda in `aws/lambda`: `aws lambda create-function --function-name LambdaFunctionName --runtime "python3.13" --role arn:aws:iam::863643366491:role/LambdaDynamoDBExecutionRole --zip-file "fileb://package.zip" --handler EmailIngestionLambdaHandler.lambda_handler`

## Modifying Existing Lambda Function
1. Install any new packages required in `aws/lambda`: `pip3 install --target package/ -r requirements.txt`
1. Rezip packages if new ones added `aws/lambda`: `pip3 install --target package/ -r requirements.txt`
2. Readd handler to zip in `aws/lambda/package/`: `zip -r  ../package.zip .`
3. Modify lambda: `aws lambda update-function-code --function-name arn:aws:lambda:us-east-1:863643366491:function:LambdaFunctionName --zip-file "fileb://package.zip"`