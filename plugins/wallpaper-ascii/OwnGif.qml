import QtQuick

AnimatedImage {
    property string path: ""
    readonly property bool ready: status === AnimatedImage.Ready
    readonly property bool failed: status === AnimatedImage.Error

    source: path === "" ? "" : "file://" + encodeURI(path).replace(/#/g, "%23").replace(/\?/g, "%3F")
}
