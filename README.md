# CourseDrop — Student Assignment Submission Portal

A cloud-native academic assignment submission portal that replaces scattered email and chat submissions with a single upload workflow backed by organized course folders in **Amazon S3**.

Built with **React 19**, **TypeScript**, **Tailwind CSS v4**, **Vite 8**, **Express 4**, **Multer**, and **`@aws-sdk/client-s3`**, alongside an optional companion **Python / Streamlit / Boto3** local client in [`streamlit_app/`](streamlit_app/).

---

## Overview

Instructors often collect assignments across email, messaging apps, and shared drives. **CourseDrop** centralizes submissions into one clean interface:

1. Students pick a course (**Cloud Fundamentals** or **Data Structures**), enter their details, and attach a file via drag-and-drop or file browser.
2. Client- and server-side validation verify file type, non-empty content, size limit (15 MB), email format, and field lengths before uploading.
3. Uploads return an immediate confirmation receipt with a reference ID, copy button, and download link.
4. Course folders support search, sorting, plain-text preview, safe file downloads, metadata edits (in place), and CSV export — while blocking deletions to preserve submitted work.

---

## AWS S3 Architecture & Security

![CourseDrop AWS Architecture — Amazon S3 Storage & Access Control](docs/aws-architecture.jpg)

<details>
<summary>View end-to-end application flow diagram (Mermaid)</summary>

```mermaid
flowchart LR
    Student["Student Browser\nReact 19 · TypeScript · Vite 8"]

    subgraph Server["Backend Application Layer (Node.js)"]
        API["Express 4 API + Multer\n15 MB cap · Allowlist · Key sanitizer\nDELETE returns 403 Forbidden"]
        SDK["AWS SDK v3\n@aws-sdk/client-s3"]
        API --> SDK
    end

    subgraph AWS["AWS Cloud — Region: ap-southeast-2"]
        IAM["Dedicated IAM User\nLeast-Privilege Inline Policy\nServer-side env credentials only"]
        subgraph S3["Private Amazon S3 Bucket\nBlock All Public Access · SSE-S3 Encryption"]
            P1["cloud-fundamentals/"]
            P2["data-structures/"]
        end
        IAM -->|"ListBucket (prefix-scoped)\nGetObject · PutObject"| S3
    end

    subgraph Local["Zero-Config Local Fallback"]
        Mirror["s3-bucket-local/\nMirrored course folders + _manifest.json"]
    end

    PyClient["Optional Companion Client\nPython · Streamlit · Boto3"]

    Student -->|"HTTPS / REST & Multipart\nNo AWS keys in browser"| API
    SDK -->|"AWS env vars configured"| IAM
    SDK -.->|"AWS env vars omitted"| Mirror
    PyClient -->|"Direct local upload/list"| IAM

    style AWS fill:#f0f7f4,stroke:#1f5c4a,stroke-width:2px
    style S3 fill:#ffffff,stroke:#1f5c4a,stroke-width:1.5px
    style Server fill:#f6f7f5,stroke:#66706a,stroke-width:1.5px
    style Local fill:#fafaf7,stroke:#c9c9c0,stroke-dasharray: 5 5
```

</details>

### Request Flow Overview

| Operation | Path | AWS Action / Safeguard |
| --- | --- | --- |
| **Upload** | Browser → `POST /api/submissions` → S3 | Validates extension, non-empty size, ≤ 15 MB, email/lengths; adds 4-hex suffix; calls `PutObjectCommand` into `<course>/` |
| **Browse / Search** | Browser → `GET /api/submissions` → S3 | Paginated `ListObjectsV2Command` (`ContinuationToken`) + `HeadObjectCommand` metadata read |
| **Preview** | Browser → `GET /api/submissions/preview` → S3 | Strict key validation; `GetObjectCommand`; returns UTF-8 plain text only (≤ 256 KB, text extensions) |
| **Download** | Browser → `GET /api/submissions/download` → S3 | `GetObjectCommand`; enforces `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff` |
| **Edit Metadata** | Browser → `PUT /api/submissions` → S3 | `CopyObjectCommand` (`MetadataDirective: 'REPLACE'`) updates metadata in place without deleting files |
| **Delete** | Browser → `DELETE /api/submissions` | **Blocked (`403 Forbidden`)** — student submissions are preserved |

### Bucket Configuration
- **Private bucket** deployed in **`ap-southeast-2`** with **Block all public access** enabled.
- **Default encryption:** **SSE-S3** (server-side encryption with Amazon S3 managed keys).
- **Course-scoped prefixes:** `cloud-fundamentals/` and `data-structures/`.
- **Server-only credentials:** AWS keys are loaded exclusively on the Express backend from environment variables and never exposed to the browser.

### Least-Privilege IAM Inline Policy

Create a dedicated IAM user for the portal and attach this scoped inline policy (replace `<YOUR_BUCKET_NAME>` with your bucket name):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::<YOUR_BUCKET_NAME>",
      "Condition": {
        "StringLike": {
          "s3:prefix": [
            "cloud-fundamentals/*",
            "data-structures/*"
          ]
        }
      }
    },
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject"
      ],
      "Resource": [
        "arn:aws:s3:::<YOUR_BUCKET_NAME>/cloud-fundamentals/*",
        "arn:aws:s3:::<YOUR_BUCKET_NAME>/data-structures/*"
      ]
    }
  ]
}
```

> **Note:** In the web portal, `DELETE /api/submissions` intentionally returns `403 Forbidden` so students can only upload, read, and update submission details without deleting stored files. You can omit `s3:DeleteObject` from the IAM policy if you only need student-facing upload/read access.

---

## Key Features & Hardening

- **Defense-in-depth validation:** Both client and server enforce non-empty (0-byte rejection) uploads, an allowed-extension allowlist (`.pdf`, `.doc`, `.docx`, `.txt`, `.md`, `.csv`, `.xlsx`, `.pptx`, `.py`, `.ipynb`, `.zip`, `.png`, `.jpg`, `.jpeg`, `.json`), a 15 MB size limit, email format + 120-character limit, and bounded field lengths.
- **Collision-safe object keys:** Uploaded filenames are sanitized and stamped with the date, student identifier/slug, and a **4-hex random suffix** (e.g., `2026-12-29_s10524-a3f9_priya-sharma_lab-4.pdf`) to prevent same-day duplicate uploads from silently overwriting each other.
- **Paginated S3 listing:** `ListObjectsV2Command` loops through `ContinuationToken` / `IsTruncated` so folders with more than 1,000 objects are listed completely.
- **Safe previews, downloads & exports:**
  - Strict object-key validation prevents path traversal (`..`, backslashes, unexpected folders).
  - Plain-text files (`.txt`, `.md`, `.csv`, `.py`, `.json`, up to 256 KB) preview strictly as text in a slide-over drawer.
  - Downloads set `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
  - CSV exports neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, tab, CR).
- **Zero-config local fallback:** When AWS environment variables are omitted, the server automatically mirrors the bucket layout inside `s3-bucket-local/` (excluded from Git) and pre-seeds 5 academic records so the app runs out of the box.
- **In-place metadata editing:** Students can fix typos in submission details (name, ID, email, title, comments) via `PUT /api/submissions` while keeping the original uploaded file untouched.

---

## Demo & Screenshots

> _Replace the placeholders below with your recorded demo video link and screenshots after uploading them to your repository or hosting platform._

- **Demo Video:** `[Watch Demo Video](https://your-demo-link-here)`

| Submit View | Course Folders & Preview Drawer |
| --- | --- |
| `![Submit View](docs/screenshots/submit-view.png)` | `![Folders View](docs/screenshots/folders-view.png)` |

| Confirmation Receipt | Edit Submission Details |
| --- | --- |
| `![Confirmation Receipt](docs/screenshots/receipt.png)` | `![Edit Drawer](docs/screenshots/edit-drawer.png)` |

---

## Local Setup (Windows PowerShell)

```powershell
# 1. Clone the repository
git clone https://github.com/mohdanaskhan01/coursedrop-student-assignment-submission-portal.git
cd coursedrop-student-assignment-submission-portal

# 2. Install dependencies
npm install

# 3. Configure environment variables (optional for local mode; required for AWS S3)
Copy-Item .env.example .env
# Edit .env and set AWS_REGION, S3_BUCKET_NAME, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY

# 4. Run in development mode (http://localhost:3000)
npm run dev
```

### Production Build & Start (Windows PowerShell)

```powershell
npm run build
$env:NODE_ENV="production"; npm start
```

### Useful Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts Express + Vite dev middleware on `http://localhost:3000` (respects `PORT`) |
| `npm run lint` | Runs TypeScript type checking (`tsc --noEmit`) |
| `npm run build` | Builds the frontend bundle and copies `src/assets/` into `dist/` |
| `npm start` | Runs `node server.ts` (set `$env:NODE_ENV="production"` to serve `dist/`) |
| `npm run clean` | Cross-platform cleanup of `dist/` and `server.js` |

---

## Companion Python / Streamlit / Boto3 App

A lightweight standalone Python client using **Streamlit** and **Boto3** is included in [`streamlit_app/`](streamlit_app/). See [`streamlit_app/README.md`](streamlit_app/README.md) for virtual environment setup, IAM policy guidance, and run instructions.

---

## Project Structure

```text
├── server.ts                         # Express server, API routes & validation
├── server/
│   └── storage.ts                    # Amazon S3 & local bucket fallback storage layer
├── src/
│   ├── App.tsx                       # Workspace shell & course folder sidebar
│   ├── types.ts                      # Shared TypeScript interfaces
│   ├── index.css                     # Tailwind CSS v4 theme tokens
│   ├── utils/
│   │   └── format.ts                 # Byte size & date formatting helpers
│   └── components/
│       ├── SubmitView.tsx            # Assignment upload form & confirmation receipt
│       ├── FoldersView.tsx           # Course browser, search, sort, CSV export & preview drawer
│       └── EditSubmissionDrawer.tsx  # In-place submission metadata editor
├── streamlit_app/
│   ├── app.py                        # Standalone Streamlit + Boto3 client
│   ├── requirements.txt              # Python dependencies
│   └── README.md                     # Local Python & IAM setup guide
├── .env.example                      # Environment variable template (no real secrets)
├── vite.config.ts                    # Vite 8 build & asset copy configuration
└── tsconfig.json                     # TypeScript configuration
```
