# Deployment operations

> **Status:** This document describes the earlier Google Cloud Scheduler and Cloud Run deployment approach. Production hosting and object-storage providers have not been selected, and this procedure is not part of the current local RustFS setup. Revisit it after deployment providers are agreed.

## Configure automatic cleanup

CloudBox uses an hourly Google Cloud Scheduler job to invoke the protected maintenance endpoint. The job removes expired Trash items and cleans up abandoned or permanently deleted storage objects.

### Before you start

- A Google Cloud project exists.
- The CloudBox API is deployed to Cloud Run.
- You are signed in with permission to:
  - Enable Google Cloud services.
  - Create and manage service identities.
  - Update the Cloud Run service and its access policy.
  - Create and update Cloud Scheduler jobs.

### Keep object storage private

- Disable public bucket access and provider-hosted public access URLs.
- Do not attach a public custom domain to the bucket.
- Keep object-storage credentials on the API and streaming services; never expose them to the client.
- Scope credentials to the CloudBox bucket. Grant only the required read, write, delete, and multipart operations, including `ListMultipartUploads` and `AbortMultipartUpload` for cleanup.
- Verify the bucket's public-access setting with the selected provider before serving user files.

### Create or update the cleanup job

From the project root, run this in PowerShell:

```powershell
./scripts/enable-trash-cleanup.ps1 `
  -ProjectId YOUR_GOOGLE_CLOUD_PROJECT `
  -Region YOUR_CLOUD_RUN_REGION `
  -ApiServiceName YOUR_CLOUD_RUN_API_SERVICE
```

The script enables required services, creates a dedicated scheduler identity, grants it access to the API, configures the API to trust that identity, and creates or updates the hourly job. The schedule runs at the start of each hour in `Africa/Nairobi` time. On completion, the script prints the cleanup URL, identity, and audience.

### Verify the job

Run:

```powershell
gcloud scheduler jobs describe cloudbox-trash-cleanup `
  --project YOUR_GOOGLE_CLOUD_PROJECT `
  --location YOUR_CLOUD_RUN_REGION
```

Confirm the job exists and is enabled. Until setup completes successfully, automatic storage cleanup is not enabled in the deployed app.

## What the job cleans up

- Upload reservations that have expired, releasing their reserved quota.
- Failed object deletions recorded in the database cleanup outbox.
- Incomplete multipart uploads under `staging/` that are older than three hours.
- Items that have remained in Trash for 30 days.

For the data flow and why cleanup is needed, see [Architecture](ARCHITECTURE.md#trash-restore-and-storage-usage).
