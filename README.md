# Gmail Sentinel

An AI Email Labeling Agent.

## Setup

### 1. Google Cloud / Firebase Project

- Create a new project on [Google Cloud Console](https://console.cloud.google.com/).
- Go to the [Firebase Console](https://console.firebase.google.com/) and add Firebase to your Google Cloud project.

### 2. Enable APIs

- In the Google Cloud Console, enable the following APIs:
  - Gmail API
  - Cloud Functions API
  - Cloud Pub/Sub API
  - Cloud Firestore API

### 3. OAuth 2.0 Consent Screen

- In the Google Cloud Console, configure the OAuth 2.0 consent screen.
- Add the following scopes:
  - `https://www.googleapis.com/auth/gmail.modify`
  - `https://www.googleapis.com/auth/userinfo.email`
  - `https://www.googleapis.com/auth/userinfo.profile`

### 4. Deploy

- **Frontend:**
  - `cd frontend`
  - `npm install`
  - `npm run build`
  - `firebase deploy --only hosting`
- **Backend:**
  - `cd backend`
  - `npm install`
  - `firebase deploy --only functions`
