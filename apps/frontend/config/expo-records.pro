# SDK 54 reads @Field and @Required via Kotlin reflection. Renaming these
# annotations breaks RecordTypeConverter at startup (ExpoSplashScreen.setOptions).
-keep @interface expo.modules.kotlin.records.** { *; }
