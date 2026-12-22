pragma ComponentBehavior: Bound

import QtQuick
import Quickshell

Item {
    id: root

    required property int count
    required property real speed
    required property real wind
    required property color tint
    property bool active: true
    property bool shaderUnavailable: false

    Loader {
        id: shaderLoader

        anchors.fill: parent
        active: !root.shaderUnavailable && root.width > 0 && root.height > 0
        source: root.shaderUnavailable ? "" : Quickshell.shellPath("components/effects/SnowShader.qml")

        onStatusChanged: {
            if (status === Loader.Error)
                Qt.callLater(() => {
                    root.shaderUnavailable = true;
                });
        }
    }

    Binding {
        target: shaderLoader.item
        property: "active"
        value: root.active
        when: !!shaderLoader.item
    }
    Binding {
        target: shaderLoader.item
        property: "baseSpeed"
        value: root.speed
        when: !!shaderLoader.item
    }
    Binding {
        target: shaderLoader.item
        property: "windSpeed"
        value: root.wind
        when: !!shaderLoader.item
    }
    Binding {
        target: shaderLoader.item
        property: "density"
        value: Math.max(0.03, Math.min(1, root.count / 350))
        when: !!shaderLoader.item
    }
    Binding {
        target: shaderLoader.item
        property: "sizeScale"
        value: 0.45
        when: !!shaderLoader.item
    }
    Binding {
        target: shaderLoader.item
        property: "opacityScale"
        value: 0.9
        when: !!shaderLoader.item
    }
    Binding {
        target: shaderLoader.item
        property: "edgeSoftness"
        value: 0.0
        when: !!shaderLoader.item
    }
    Binding {
        target: shaderLoader.item
        property: "tint"
        value: root.tint
        when: !!shaderLoader.item
    }

    Loader {
        anchors.fill: parent
        active: root.shaderUnavailable && root.active && root.width > 0 && root.height > 0
        source: "LegacySnowParticles.qml"

        onItemChanged: {
            if (!item)
                return;
            item.count = Qt.binding(() => root.count);
            item.speed = Qt.binding(() => root.speed);
            item.wind = Qt.binding(() => root.wind);
            item.tint = Qt.binding(() => root.tint);
            item.active = Qt.binding(() => root.active);
        }
    }
}
