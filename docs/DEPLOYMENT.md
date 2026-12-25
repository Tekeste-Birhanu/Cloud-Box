# Deployment operations

> **Status:** The provider stack is selected: Cloudflare Pages, Cloud Run, Neon Postgres, and Cloudflare R2. This guide records the deployment topology and remaining verification work. CloudBox has not yet been deployed.

## Selected topology

- Cloudflare Pages serves the client at `https://thecloudbox.pages.dev`; its Function proxies `/api/*` to the Cloud Run API using `CLOUD_RUN_API_ORIGIN`. Set `APP_ORIGIN` to `https://thecloudbox.pages.dev` and `GOOGLE_REDIRECT_URI` to `https://thecloudbox.pages.dev/api/auth/google/callback` on the Cloud Run API. Register the same redirect URI in the Google OAuth client.
- Cloud Run runs the Express API and the upload streaming service as separate services. The API returns upload URLs using `UPLOAD_SERVICE_ORIGIN`, so this origin must point to the deployed upload service. The upload service already serves h2c in production; enable end-to-end HTTP/2 for that Cloud Run service with `gcloud run services update YOUR_UPLOAD_SERVICE --use-http2`. This is required for Cloud Run large-upload requests, because its 32 MiB request-size limit applies to HTTP/1.
- Cloudflare Access gates the Pages hostname for the owner and invited reviewers. Add a separate Access application for any custom domain and preview hostnames that should be gated. The Cloud Run API origin remains publicly reachable at the network layer, so set the same random secret as `CLOUD_RUN_ORIGIN_SECRET` in the Cloud Run API and as an encrypted Pages Function secret. The Pages Function overwrites the `x-cloudbox-origin-secret` header; the API rejects direct user-facing API requests without a matching secret. `/health` remains available for health checks, and maintenance calls continue to require their existing Google OIDC identity. The upload endpoint is separately protected by its short-lived, one-use bearer token.
- Neon Postgres stores account data, file metadata, sessions, and rate-limit counters. The CloudBox project is `cloudbox` (`empty-haze-85024697`) in `aws-eu-central-1` (Frankfurt), with the `main` branch and `neondb` database. The `cloudbox_app` role is scoped to read/write access. The ten checked-in Prisma migrations were applied to `main`; a Prisma query using the pooled application role succeeded. Configure the production `DATABASE_URL` on both Cloud Run services using the pooled `cloudbox_app` connection URL. Use the direct owner connection only for Prisma migrations, stored separately as a deployment or CI secret and never configured as a runtime Cloud Run variable.
- Cloudflare R2 stores file bytes. Configure `OBJECT_STORAGE_ENDPOINT`, `OBJECT_STORAGE_REGION`, `OBJECT_STORAGE_BUCKET`, `OBJECT_STORAGE_ACCESS_KEY`, and `OBJECT_STORAGE_SECRET_KEY` only on the Cloud Run services. Keep the bucket private and grant credentials only the required object and multipart operations.
- Cloud Scheduler calls the protected maintenance endpoint hourly using the checked-in setup script.

The local workflow remains PostgreSQL and RustFS via Docker Compose. It does not require production credentials.

The live Pages frontend returned HTTP 200 during setup verification. Its `/api/auth/session` endpoint returned `API_UNAVAILABLE` with “The API is not configured,” so the Pages `CLOUD_RUN_API_ORIGIN` secret and Cloud Run API are not yet connected.

To retrieve the application connection URL in an authenticated deployment workflow, run `neon connection-string main --project-id empty-haze-85024697 --database-name neondb --role-name cloudbox_app --pooled --ssl verify-full`. Treat the output as a password-bearing secret and put it directly into the Cloud Run secret setting without copying it into source files.

## Capacity and transfer checks

The current CloudBox project-wide storage cap is 8,000,000,000 bytes. Cloudflare's current R2 Standard free allowance is 10 GB-month of storage, one million Class A requests, ten million Class B requests, and no egress transfer charge. The 8 GB project cap fits within the R2 storage allowance if the account has no other R2 usage consuming it. Usage beyond included allowances may be billed; R2 requires billing activation. Confirm the account's current limits and billing setup before deployment. See [R2 pricing](https://developers.cloudflare.com/r2/pricing/).

Neon's current Free plan includes 1 GB of Postgres storage, 100 CU-hours, and 5 GB of public network transfer per project each month. Public transfer is shared across the database, Object Storage, and Functions, though CloudBox selects R2 rather than Neon Object Storage. Neon suspends project compute when Free plan limits are reached. Confirm that the actual database size and request volume fit before using Free in the deployed demo. See [Neon plans](https://neon.com/docs/introduction/plans).

Cloud Run permits request timeouts up to 60 minutes. Google documents a 32 MiB maximum HTTP/1 request size, with no request-size limit for HTTP/2. CloudBox's production upload service already uses h2c, so enable end-to-end HTTP/2 on that Cloud Run service and verify a file larger than 32 MiB after deployment. The API's control requests remain small. See [Cloud Run quotas](https://cloud.google.com/run/quotas), [HTTP/2 configuration](https://cloud.google.com/run/docs/configuring/http2), and [request timeouts](https://cloud.google.com/run/docs/configuring/request-timeout).

Cloud Run includes 1 GiB per month of outbound transfer within North America in its Free Tier. CloudBox downloads pass from R2 through the Cloud Run API, so R2's free egress does not remove Cloud Run's outbound transfer cost. Estimate expected reviewer downloads and check the selected region's current pricing. See [Cloud Run pricing](https://cloud.google.com/run/pricing) and [Google Cloud Free Tier](https://cloud.google.com/free/docs/free-cloud-features).

Cloud Run's public service URL must not provide a way around the private demo access gate. The Pages Function and API code now support a shared origin secret; set it in both providers before the new Pages deployment is exposed. Then verify direct API calls without the secret are rejected while browser sessions, Google OAuth callbacks, health checks, and Cloud Scheduler calls still work.

## Configure automatic cleanup

CloudBox uses an hourly Google Cloud Scheduler job to invoke the protected maintenance endpoint. The job removes expired Trash items and cleans up abandoned or permanently deleted storage objects.

### Before you start

- A Google Cloud project exists and Cloud Run services are deployed.
- Neon, R2, and Cloudflare Pages have been configured with the required production settings.
- The Cloud Run upload service is configured for end-to-end HTTP/2, and the Pages-to-API secret is installed in both providers.
- You are signed in with permission to enable Google Cloud services, create and manage service identities, update Cloud Run service access, and create or update Cloud Scheduler jobs.

### Keep object storage private

- Disable public bucket access and provider-hosted public access URLs.
- Do not attach a public custom domain to the bucket.
- Keep R2 credentials on the Cloud Run API and upload services; never expose them to the client or Pages environment.
- Scope credentials to the CloudBox bucket. Grant only required read, write, delete, and multipart operations, including `ListMultipartUploads` and `AbortMultipartUpload` for cleanup.
- Verify the bucket's public-access setting before serving user files.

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
