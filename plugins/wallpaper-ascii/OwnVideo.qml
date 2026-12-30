import QtQuick
import QtMultimedia
import Caelestia.Config

// Silent, looping playback. No audio output: whatever draws the real wallpaper
// is in charge of sound.
Item {
    id: root

    property string path: ""
    property int fillMode: VideoOutput.PreserveAspectCrop
    property bool ready: false
    readonly property bool failed: player.error !== MediaPlayer.NoError
    readonly property bool paused: GlobalConfig.background.videoWallpaperPaused

    function apply(): void {
        if (root.path === "")
            return;
        if (root.paused)
            player.pause();
        else
            player.play();
    }

    onPausedChanged: root.apply()

    MediaPlayer {
        id: player

        source: root.path === "" ? "" : "file://" + encodeURI(root.path).replace(/#/g, "%23").replace(/\?/g, "%3F")
        videoOutput: output
        loops: MediaPlayer.Infinite

        onSourceChanged: root.ready = false
        onMediaStatusChanged: {
            if (mediaStatus === MediaPlayer.LoadedMedia || mediaStatus === MediaPlayer.BufferedMedia) {
                root.ready = true;
                root.apply();
            }
        }
    }

    VideoOutput {
        id: output

        anchors.fill: parent
        // VideoOutput has no tiling modes; its three others match Image's.
        fillMode: root.fillMode <= VideoOutput.PreserveAspectCrop ? root.fillMode : VideoOutput.PreserveAspectCrop
    }
}
