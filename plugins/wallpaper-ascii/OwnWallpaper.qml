import QtQuick

// A private copy of the wallpaper, only used while the shell is not drawing one
// itself (skwd or Plasma draws it instead, which a widget cannot read). Never
// visible: it is just the texture the art is made from.
Item {
    id: root

    property string path: ""
    property int fillMode: Image.PreserveAspectCrop

    readonly property string extension: root.path.split(".").pop().toLowerCase()
    readonly property bool isVideo: ["mp4", "webm", "mkv", "avi", "mov", "wmv", "flv"].includes(root.extension)
    readonly property bool isGif: root.extension === "gif"
    readonly property bool ready: content.item?.ready ?? false
    readonly property bool failed: content.item?.failed ?? false

    Loader {
        id: content

        anchors.fill: parent
        // QtMultimedia is only loaded for videos.
        source: root.path === "" ? "" : root.isVideo ? "OwnVideo.qml" : root.isGif ? "OwnGif.qml" : "OwnImage.qml"

        onLoaded: {
            item.path = Qt.binding(() => root.path);
            item.fillMode = Qt.binding(() => root.fillMode);
        }
    }
}
