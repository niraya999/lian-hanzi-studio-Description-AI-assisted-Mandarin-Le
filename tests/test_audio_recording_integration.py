from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / 'index.html').read_text(encoding='utf-8')
SW = (ROOT / 'sw.js').read_text(encoding='utf-8')
ENGINE = (ROOT / 'audio-recording-engine.mjs').read_text(encoding='utf-8')
UI = (ROOT / 'audio-recording-ui.js').read_text(encoding='utf-8')
WORKER = (ROOT / 'mp3-encoder.worker.js').read_text(encoding='utf-8')


class AudioRecordingIntegration(unittest.TestCase):
    def test_recording_settings_and_player_controls_exist(self):
        for element in ('enableAudioRecording', 'rememberRecordingConsent', 'reuseAudioCapture', 'recordingAutoStop', 'recordingBitrate', 'disconnectAudioCapture', 'startAudioRecording', 'stopAudioRecording', 'cancelAudioRecording'):
            self.assertIn(f'id="{element}"', HTML)
        self.assertIn('MP3 Ready', UI)
        self.assertIn('Encoding MP3...', UI)
        self.assertIn('Recording Failed', UI)

    def test_uses_existing_cache_and_keeps_recordings_out_of_suno_source_validation(self):
        self.assertIn("indexedDB.open('lhs-mp3-cache-v1',1)", HTML)
        self.assertEqual(HTML.count("indexedDB.open('lhs-mp3-cache-v1',1)"), 1)
        self.assertIn('putRecording(recording)', HTML)
        self.assertIn("sourceType==='recording'", HTML)
        self.assertIn("sourceType!=='recording'", HTML)
        self.assertIn('Pending recordings were preserved', HTML)

    def test_recording_is_native_authorized_audio_only(self):
        self.assertIn("['authorized-native-audio', 'imported-local-audio']", ENGINE)
        self.assertIn("(audio.currentSrc || audio.src || '').startsWith('blob:')", ENGINE)
        self.assertNotIn('getUserMedia', ENGINE)
        self.assertIn('Suno embeds and restricted sources are not supported', ENGINE)

    def test_worker_encodes_locally_and_precache_is_versioned(self):
        self.assertIn("importScripts('./vendor/audio/lamejs.iife.js')", WORKER)
        self.assertIn('new lamejs.Mp3Encoder(channelCount, 44100, bitrate)', WORKER)
        for path in ('./audio-recording-ui.js?v=1', './audio-recording-engine.mjs', './audio-capture.worklet.js', './mp3-encoder.worker.js', './vendor/audio/lamejs.iife.js'):
            self.assertIn(path, SW)
        self.assertRegex(SW, r"lhs-shell-v\d+")
        self.assertIn('v0.8.12-beta', HTML)
        self.assertIn('id="openLivingBookEngine"', HTML)
        self.assertIn('id="livingBookFrame"', HTML)
        self.assertIn('window.lhsDriveBroker=', HTML)
        self.assertIn("connect(false,force?'select_account':'')", HTML)
        self.assertIn("function connect(auto=false,prompt='',readOnly=false)", HTML)
        self.assertIn('client.requestAccessToken({prompt})', HTML)
        self.assertIn('id="livingBook"', HTML)
        self.assertIn('id="openLivingBookEngine" data-tab="living-book"', HTML)
        self.assertIn('id="openLcfModule" class="hub-app-card"', HTML)
        self.assertIn('id="openSettings" class="hub-app-card"', HTML)
        self.assertIn('id="openLearn" class="hub-app-card"', HTML)
        self.assertIn("window.showTab('learn')", HTML)
        self.assertIn("window.showTab('settings')", HTML)
        LBE = (ROOT / 'living-book-engine' / 'drive-auth.mjs').read_text(encoding='utf-8')
        LBE_HTML = (ROOT / 'living-book-engine' / 'index.html').read_text(encoding='utf-8')
        self.assertIn('broker.requestAccessToken({ force })', LBE)
        self.assertNotIn('accounts.google.com/gsi/client', LBE_HTML)
        self.assertIn("if(restoreSession()){", HTML)
        self.assertIn("el('lhsDriveSignIn').onclick=", HTML)
        self.assertNotIn("function bootReconnect()", HTML)

    def test_google_drive_logout_is_available_in_settings_and_clears_lbe_session(self):
        self.assertIn('id="logoutGoogleDrive"', HTML)
        self.assertIn('id="googleDriveAccountStatus"', HTML)
        self.assertIn('logout:()=>logoutGoogleDrive()', HTML)
        self.assertIn("putPref(linked,null);clearSession()", HTML)
        self.assertIn('sessionStorage.removeItem(SESSION_KEY)', HTML)
        self.assertIn("postMessage({type:'lhs-drive-disconnected'},location.origin)", HTML)
        self.assertIn('oauth2.revoke(previousToken', HTML)
        self.assertIn("event.data?.type !== 'lhs-drive-disconnected'", (ROOT / 'living-book-engine' / 'voices-reader.mjs').read_text(encoding='utf-8'))

    def test_sync_is_manual_and_never_overwrites_a_drive_mp3(self):
        self.assertIn('Sync All Ready MP3', HTML)
        self.assertIn("if(chooseAudio(await list(id)))throw Error('A MP3 already exists", HTML)
        self.assertIn('Uploaded song.mp3 could not be verified', HTML)
        self.assertIn('removeKey(cacheKey)', HTML)


if __name__ == '__main__':
    unittest.main()
