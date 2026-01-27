#!/bin/bash

# Configuration - Change these or set them as environment variables
PROJECT_ID=$(gcloud config get-value project)
SERVICE_NAME="gemini-live-translate"
REGION="us-central1"
REPO_NAME="app-repo"
IMAGE_TAG="$REGION-docker.pkg.dev/$PROJECT_ID/$REPO_NAME/$SERVICE_NAME"

echo "Deploying $SERVICE_NAME to $REGION in project $PROJECT_ID..."

# Enable necessary APIs
echo "Enabling necessary Google Cloud APIs..."
gcloud services enable \
  cloudbuild.googleapis.com \
  run.googleapis.com \
  aiplatform.googleapis.com \
  artifactregistry.googleapis.com

# Create Artifact Registry repository if it doesn't exist
echo "Ensuring Artifact Registry repository exists..."
gcloud artifacts repositories describe $REPO_NAME --location=$REGION > /dev/null 2>&1 || \
  gcloud artifacts repositories create $REPO_NAME \
    --repository-format=docker \
    --location=$REGION \
    --description="Docker repository for $SERVICE_NAME"

# Grant Cloud Build service account permission to push to Artifact Registry
PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
BUILD_SERVICE_ACCOUNT="$PROJECT_NUMBER-compute@developer.gserviceaccount.com"

echo "Granting necessary roles to service account: $BUILD_SERVICE_ACCOUNT"
gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$BUILD_SERVICE_ACCOUNT" \
  --role="roles/artifactregistry.writer"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$BUILD_SERVICE_ACCOUNT" \
  --role="roles/logging.logWriter"

echo "Granting Vertex AI User role to service account: $BUILD_SERVICE_ACCOUNT"
gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$BUILD_SERVICE_ACCOUNT" \
  --role="roles/aiplatform.user"

# Build the image using Cloud Build
gcloud builds submit --tag $IMAGE_TAG

# Deploy to Cloud Run
gcloud run deploy $SERVICE_NAME \
  --image $IMAGE_TAG \
  --platform managed \
  --region $REGION \
  --allow-unauthenticated \
  --set-env-vars="GCLOUD_PROJECT=$PROJECT_ID,GCLOUD_LOCATION=$REGION"

echo "Deployment complete!"
gcloud run services describe $SERVICE_NAME --platform managed --region $REGION --format 'value(status.url)'
