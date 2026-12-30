import QtQuick

Image {
    property string path: ""
    readonly property bool ready: status === Image.Ready
    readonly property bool failed: status === Image.Error

    source: path === "" ? "" : "file://" + encodeURI(path).replace(/#/g, "%23").replace(/\?/g, "%3F")
    asynchronous: true
}
