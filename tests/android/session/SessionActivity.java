package test.lymo.session;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Bundle;
import android.os.SystemClock;
import java.io.IOException;
import java.io.InputStream;

/** Synthetic Android metadata and an elapsed-time clock. No audio or network. */
public final class SessionActivity extends Activity {
    private static MediaSession session;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        boolean paused = getIntent().getBooleanExtra("paused", false);
        int position = getIntent().getIntExtra("position", 0);
        if (session == null) {
            session = new MediaSession(getApplicationContext(), "lymo-test");
            MediaMetadata.Builder metadata = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, "달빛 산책")
                .putString(MediaMetadata.METADATA_KEY_ARTIST, "예시 가수")
                .putString(MediaMetadata.METADATA_KEY_ALBUM, "강 너머의 밤")
                .putLong(MediaMetadata.METADATA_KEY_DURATION, 60_000L);
            try (InputStream cover = getAssets().open("moon.jpg")) {
                Bitmap artwork = BitmapFactory.decodeStream(cover);
                metadata.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, artwork);
            } catch (IOException ignored) {
                // The plain seed also works without artwork.
            }
            session.setMetadata(metadata.build());
        }
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SEEK_TO)
            .setState(paused ? PlaybackState.STATE_PAUSED : PlaybackState.STATE_PLAYING,
                position, paused ? 0 : 1, SystemClock.elapsedRealtime())
            .build());
        session.setActive(true);
        finish();
    }
}
