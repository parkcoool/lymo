import admin from "firebase-admin";

process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
const db = admin.firestore(admin.initializeApp({ projectId: "demo-lymo" }));
try {
  const story = db.doc("stories/demo-43c296f762ac996a1350cbfd-ko");
  const [doc, buckets] = await Promise.all([story.get(), story.collection("buckets").get()]);
  const reactions = buckets.docs.reduce((sum, d) => sum + (d.data().counts?.["🔥"] ?? 0), 0);
  console.log(JSON.stringify({ ...doc.data().stats, reactions }));
} finally {
  await db.terminate();
}
