import admin from "firebase-admin";

process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
const db = admin.firestore(admin.initializeApp({ projectId: "demo-lymo" }));
try {
  const story = db.doc("stories/demo-43c296f762ac996a1350cbfd-ko");
  const [doc, buckets] = await Promise.all([story.get(), story.collection("buckets").get()]);
  const reactions = buckets.docs.reduce((sum, d) => sum + (d.data().counts?.["🔥"] ?? 0), 0);
  const reports = await db.collection("storyReports").where("trackId", "==", "demo-49e343a5fc301822bc63c806").get();
  const lastLineReports = reports.docs.filter(doc => {
    const { line, stage, reason, language } = doc.data();
    return line === 127 && reason === "translation" && stage === "saved" && language === "ko";
  }).length;
  console.log(JSON.stringify({ ...doc.data().stats, reactions, lastLineReports }));
} finally {
  await db.terminate();
}
