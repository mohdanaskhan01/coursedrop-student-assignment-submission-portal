# CourseDrop — Local Python + Streamlit + Boto3 Setup

This folder contains the local Python implementation of the Student Assignment Submission Portal using **Streamlit** and **Boto3** with a single **Amazon S3** bucket and two course folders.

## 1. Bucket Structure

Create one private S3 bucket (with "Block all public access" enabled) and two folder prefixes:

```text
s3://<your-bucket-name>/
├── cloud-fundamentals/
└── data-structures/
```

## 2. Minimal IAM Policy

Attach a least-privilege IAM policy to a dedicated local test user:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:ListBucket"],
      "Resource": "arn:aws:s3:::<your-bucket-name>",
      "Condition": {
        "StringLike": {
          "s3:prefix": ["cloud-fundamentals/*", "data-structures/*"]
        }
      }
    },
    {
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject"],
      "Resource": [
        "arn:aws:s3:::<your-bucket-name>/cloud-fundamentals/*",
        "arn:aws:s3:::<your-bucket-name>/data-structures/*"
      ]
    }
  ]
}
```

## 3. Install and Run Locally

```bash
cd streamlit_app
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt

export AWS_REGION=us-east-1
export S3_BUCKET_NAME=<your-bucket-name>
# Configure credentials via `aws configure` or environment variables:
# export AWS_ACCESS_KEY_ID=...
# export AWS_SECRET_ACCESS_KEY=...

streamlit run app.py
```

## 4. Scope Notes

- Keep authentication out of scope and use test files only.
- No API Gateway or Lambda functions are required — Boto3 uploads directly from the local Python process to Amazon S3.
