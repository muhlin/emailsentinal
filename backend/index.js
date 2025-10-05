
const functions = require("firebase-functions");
const admin = require("firebase-admin");
const {google} = require("googleapis");
const {PubSub} = require("@google-cloud/pubsub");

admin.initializeApp();
const firestore = admin.firestore();
const pubsub = new PubSub();

exports.onUserCreate = functions.auth.user().onCreate(async (user) => {
  const {uid, email, displayName} = user;
  const oauthRefreshToken = user.providerData[0].refreshToken;

  await firestore.collection("users").doc(uid).set({
    email,
    displayName,
    oauthRefreshToken,
    agentStatus: "inactive",
  });
});


exports.activateAgent = functions.https.onCall(async (data, context) => {
  const userId = context.auth.uid;
  const userDoc = await firestore.collection("users").doc(userId).get();
  const oauthRefreshToken = userDoc.data().oauthRefreshToken;

  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({refresh_token: oauthRefreshToken});

  const gmail = google.gmail({version: "v1", auth: oauth2Client});

  const watchResponse = await gmail.users.watch({
    userId: "me",
    requestBody: {
      labelIds: ["INBOX"],
      topicName: "projects/your-gcp-project-id/topics/gmail-events",
    },
  });

  const labelsResponse = await gmail.users.labels.list({userId: "me"});
  let label = labelsResponse.data.labels.find(l => l.name === "AI Low-Priority");
  if (!label) {
    const createLabelResponse = await gmail.users.labels.create({
      userId: "me",
      requestBody: {
        name: "AI Low-Priority",
        labelListVisibility: "labelShow",
        messageListVisibility: "show",
      },
    });
    label = createLabelResponse.data;
  }

  await firestore.collection("users").doc(userId).update({
    agentStatus: "active",
    gmailHistoryId: watchResponse.data.historyId,
    lowPriorityLabelId: label.id,
  });
});



exports.learnFromDeletion = functions.pubsub.topic("gmail-events").onPublish(async (message) => {
  const {emailAddress, historyId} = JSON.parse(Buffer.from(message.data, "base64").toString());

  const userQuery = await firestore.collection("users").where("email", "==", emailAddress).get();
  if (userQuery.empty) {
    return;
  }
  const userDoc = userQuery.docs[0];
  const userId = userDoc.id;
  const {oauthRefreshToken, gmailHistoryId} = userDoc.data();

  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({refresh_token: oauthRefreshToken});

  const gmail = google.gmail({version: "v1", auth: oauth2Client});

  const historyResponse = await gmail.users.history.list({
    userId: "me",
    startHistoryId: gmailHistoryId,
  });

  const history = historyResponse.data.history;
  if (!history) {
    return;
  }

  for (const item of history) {
    if (item.labelsRemoved && item.labelsRemoved.includes("UNREAD")) {
      for (const message of item.messages) {
        const msg = await gmail.users.messages.get({userId: "me", id: message.id, format: "full"});
        const headers = msg.data.payload.headers;
        const from = headers.find(h => h.name === "From").value;
        const subject = headers.find(h => h.name === "Subject").value;
        const bodySnippet = msg.data.snippet;

        const examplesCollection = firestore.collection("users").doc(userId).collection("deletedEmailExamples");
        await examplesCollection.add({
          timestamp: admin.firestore.FieldValue.serverTimestamp(),
          from,
          subject,
          bodySnippet,
        });

        const examplesQuery = await examplesCollection.orderBy("timestamp", "desc").get();
        if (examplesQuery.size > 20) {
          await examplesQuery.docs[examplesQuery.size - 1].ref.delete();
        }
      }
    }
  }

  await firestore.collection("users").doc(userId).update({gmailHistoryId: historyId});
});



const {GoogleGenerativeAI} = require("@google/generative-ai");
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

exports.processNewEmail = functions.pubsub.topic("gmail-events").onPublish(async (message) => {
  const {emailAddress, historyId} = JSON.parse(Buffer.from(message.data, "base64").toString());

  const userQuery = await firestore.collection("users").where("email", "==", emailAddress).get();
  if (userQuery.empty) {
    return;
  }
  const userDoc = userQuery.docs[0];
  const userId = userDoc.id;
  const {oauthRefreshToken, gmailHistoryId, lowPriorityLabelId} = userDoc.data();

  const oauth2Client = new google.auth.OAuth2();
  oauth2Client.setCredentials({refresh_token: oauthRefreshToken});

  const gmail = google.gmail({version: "v1", auth: oauth2Client});

  const historyResponse = await gmail.users.history.list({
    userId: "me",
    startHistoryId: gmailHistoryId,
  });

  const history = historyResponse.data.history;
  if (!history) {
    return;
  }

  for (const item of history) {
    if (item.messagesAdded) {
      for (const message of item.messagesAdded) {
        if (message.message.labelIds.includes("INBOX")) {
          const msg = await gmail.users.messages.get({userId: "me", id: message.id, format: "full"});
          const headers = msg.data.payload.headers;
          const from = headers.find(h => h.name === "From").value;
          const subject = headers.find(h => h.name === "Subject").value;
          const bodySnippet = msg.data.snippet;

          const examplesQuery = await firestore.collection("users").doc(userId).collection("deletedEmailExamples").orderBy("timestamp", "desc").limit(10).get();
          const examples = examplesQuery.docs.map(doc => doc.data());

          const model = genAI.getGenerativeModel({model: "gemini-1.5-pro-latest"});
          const prompt = `Based on the following examples of emails that the user deleted without reading, is the user likely to delete this new email without reading it? Respond with only a single word: 'DELETE' or 'KEEP'.\n\nExamples:\n${examples.map(e => `From: ${e.from}\nSubject: ${e.subject}\nSnippet: ${e.bodySnippet}`).join("\n\n")}\n\nNew Email:\nFrom: ${from}\nSubject: ${subject}\nSnippet: ${bodySnippet}`;

          const result = await model.generateContent(prompt);
          const response = await result.response;
          const text = response.text();

          if (text.trim().toUpperCase() === "DELETE") {
            await gmail.users.messages.modify({
              userId: "me",
              id: message.id,
              requestBody: {
                addLabelIds: [lowPriorityLabelId],
              },
            });
          }
        }
      }
    }
  }

  await firestore.collection("users").doc(userId).update({gmailHistoryId: historyId});
});

