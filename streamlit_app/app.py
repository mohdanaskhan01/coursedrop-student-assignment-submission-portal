"""
CourseDrop — Student Assignment Submission Portal (Streamlit + Boto3)

Uploads student assignments directly to course folders inside a single Amazon S3 bucket.
No API Gateway or Lambda required. Keep authentication out of scope and use test files only.
"""

from datetime import datetime, timezone
import os
import re
import uuid

import boto3
from botocore.exceptions import BotoCoreError, ClientError
from dotenv import load_dotenv
import streamlit as st

load_dotenv()

COURSES = {
    "Cloud Fundamentals (CS-210)": "cloud-fundamentals",
    "Data Structures (CS-204)": "data-structures",
}

ALLOWED_TYPES = [
    "pdf", "docx", "doc", "txt", "md", "csv",
    "xlsx", "pptx", "py", "ipynb", "zip",
    "png", "jpg", "jpeg", "json",
]

MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024  # 15 MB

BUCKET_NAME = os.getenv("S3_BUCKET_NAME", "").strip()
AWS_REGION = os.getenv("AWS_REGION", "us-east-1").strip()


def slugify(value: str, fallback: str = "student", max_len: int = 32) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return cleaned[:max_len] or fallback


def sanitize_filename(original_name: str) -> str:
    base = os.path.basename(original_name or "assignment.txt")
    stem, ext = os.path.splitext(base)
    safe_stem = re.sub(r"[^a-zA-Z0-9_-]+", "-", stem).strip("-")[:64] or "assignment"
    return f"{safe_stem}{ext.lower()}"


def ascii_meta(value: str, max_len: int = 200) -> str:
    return re.sub(r"[^\x20-\x7E]", " ", value).strip()[:max_len]


def get_s3_client():
    return boto3.client("s3", region_name=AWS_REGION)


def build_object_key(folder: str, student_name: str, student_id: str, original_name: str) -> str:
    date_part = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    short_id = uuid.uuid4().hex[:4]
    id_part = f"{slugify(student_id, fallback='id', max_len=11)}-{short_id}" if student_id.strip() else short_id
    student_part = slugify(student_name, fallback="student", max_len=28)
    safe_file = sanitize_filename(original_name)
    return f"{folder}/{date_part}_{id_part}_{student_part}_{safe_file}"


def list_course_objects(client, bucket: str, folder: str):
    items = []
    token = None
    while True:
        kwargs = {"Bucket": bucket, "Prefix": f"{folder}/"}
        if token:
            kwargs["ContinuationToken"] = token
        response = client.list_objects_v2(**kwargs)
        for obj in response.get("Contents", []):
            if obj["Key"] != f"{folder}/":
                items.append(obj)
        if not response.get("IsTruncated"):
            break
        token = response.get("NextContinuationToken")
    return items


def main():
    st.set_page_config(
        page_title="CourseDrop — Assignment Submission Portal",
        layout="centered",
    )

    st.title("CourseDrop")
    st.caption("Student Assignment Submission Portal — Direct upload to Amazon S3 course folders")

    if not BUCKET_NAME:
        st.error(
            "Set S3_BUCKET_NAME (and AWS credentials) in your environment or .env file "
            "before uploading files."
        )
        st.code(
            "export AWS_REGION=us-east-1\n"
            "export S3_BUCKET_NAME=your-academic-submissions-bucket\n"
            "streamlit run app.py",
            language="bash",
        )
        st.stop()

    submit_tab, browse_tab = st.tabs(["Submit Assignment", "Browse Course Folders"])

    with submit_tab:
        st.subheader("Upload an Assignment")
        with st.form("submission_form", clear_on_submit=False):
            course_label = st.selectbox("Course", options=list(COURSES.keys()))
            col1, col2 = st.columns(2)
            with col1:
                student_name = st.text_input("Student Full Name", placeholder="Ananya Patel")
            with col2:
                student_id = st.text_input("Student ID (optional)", placeholder="S10421")

            student_email = st.text_input("Student Email (optional)", placeholder="name@university.edu")
            assignment_title = st.text_input(
                "Assignment Title",
                placeholder="Lab 1: IAM Policies & Least Privilege",
            )
            notes = st.text_area("Notes for Instructor (optional)", max_chars=500, height=90)
            uploaded_file = st.file_uploader("Select Assignment File", type=ALLOWED_TYPES)

            submitted = st.form_submit_button("Upload to S3 Folder", type="primary")

        if submitted:
            name_clean = student_name.strip()
            id_clean = student_id.strip()
            email_clean = student_email.strip()
            title_clean = assignment_title.strip()
            if len(name_clean) < 2 or len(name_clean) > 100:
                st.warning("Please enter the student's full name (2–100 characters).")
            elif len(id_clean) > 40:
                st.warning("Student ID must be 40 characters or fewer.")
            elif email_clean and (len(email_clean) > 120 or not re.match(r"^[^\s@]+@[^\s@]+\.[^\s@]+$", email_clean)):
                st.warning("Please enter a valid email address (max 120 characters) or leave it blank.")
            elif len(title_clean) < 2 or len(title_clean) > 120:
                st.warning("Please enter an assignment title (2–120 characters).")
            elif uploaded_file is None:
                st.warning("Please attach a file before submitting.")
            elif uploaded_file.size == 0:
                st.warning("Selected file is empty. Please choose a file with content.")
            elif uploaded_file.size > MAX_FILE_SIZE_BYTES:
                st.warning("File exceeds the 15 MB limit.")
            else:
                folder = COURSES[course_label]
                object_key = build_object_key(
                    folder=folder,
                    student_name=student_name,
                    student_id=student_id,
                    original_name=uploaded_file.name,
                )

                try:
                    s3 = get_s3_client()
                    s3.put_object(
                        Bucket=BUCKET_NAME,
                        Key=object_key,
                        Body=uploaded_file.getvalue(),
                        ContentType=uploaded_file.type or "application/octet-stream",
                        Metadata={
                            "student-name": ascii_meta(student_name),
                            "student-id": ascii_meta(student_id),
                            "student-email": ascii_meta(student_email),
                            "assignment-title": ascii_meta(assignment_title),
                            "original-filename": ascii_meta(os.path.basename(uploaded_file.name)),
                            "notes": ascii_meta(notes, 300),
                        },
                    )
                    st.success(f"Assignment uploaded to s3://{BUCKET_NAME}/{object_key}")
                    st.json(
                        {
                            "bucket": BUCKET_NAME,
                            "folder": f"{folder}/",
                            "key": object_key,
                            "student": student_name.strip(),
                            "assignment": assignment_title.strip(),
                            "size_bytes": uploaded_file.size,
                        }
                    )
                except (BotoCoreError, ClientError) as exc:
                    st.error(f"Upload failed: {exc}")

    with browse_tab:
        st.subheader(f"Bucket: {BUCKET_NAME}")
        selected_course = st.selectbox(
            "Course Folder",
            options=list(COURSES.keys()),
            key="browse_course",
        )
        folder = COURSES[selected_course]

        try:
            s3 = get_s3_client()
            objects = list_course_objects(s3, BUCKET_NAME, folder)
            if not objects:
                st.info(f"No files found in {folder}/ yet.")
            else:
                rows = []
                for obj in sorted(objects, key=lambda o: o["LastModified"], reverse=True):
                    rows.append(
                        {
                            "File Name": obj["Key"].split("/", 1)[1],
                            "Size (KB)": round(obj["Size"] / 1024, 1),
                            "Last Modified": obj["LastModified"].strftime("%Y-%m-%d %H:%M UTC"),
                            "S3 Key": obj["Key"],
                        }
                    )
                st.dataframe(rows, use_container_width=True, hide_index=True)
        except (BotoCoreError, ClientError) as exc:
            st.error(f"Could not list objects in {folder}/: {exc}")


if __name__ == "__main__":
    main()
