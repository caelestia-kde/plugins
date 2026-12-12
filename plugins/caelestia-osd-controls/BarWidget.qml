pragma ComponentBehavior: Bound

import QtQuick
import Quickshell
import Caelestia.Config
import qs.components
import qs.components.controls
import qs.services
import "i18n.js" as I18n

Item {
    id: root

    property var bar
    property var screen
    property var popouts
    property bool hovered: layer.containsMouse
    Config.screen: root.screen ? root.screen.name : ""

    readonly property string widgetId: "caelestiaOsdControls"
    readonly property string lang: I18n.detect(`${Quickshell.env("LC_ALL") || Quickshell.env("LC_MESSAGES") || Quickshell.env("LANG") || Qt.locale().name || "en"}`)

    implicitWidth: 32
    implicitHeight: 32

    function t(key) {
        const args = [root.lang, key];
        for (let i = 1; i < arguments.length; i++)
            args.push(arguments[i]);
        return I18n.t.apply(null, args);
    }

    function centerAlongBar(): real {
        const point = root.mapToItem(null, root.width / 2, root.height / 2);
        const vertical = Config.bar.position === "left" || Config.bar.position === "right";
        return vertical ? point.y : point.x;
    }

    function setPopout(open: bool): void {
        if (!root.popouts)
            return;
        if (open)
            root.popouts.currentCenter = root.centerAlongBar();
        root.popouts.currentName = open ? root.widgetId : "";
        root.popouts.hasCurrent = open;
        root.popouts.staysOpen = open;
    }

    function handleHover(_pos, _isHorizontal, shellPopouts): void {
        const target = shellPopouts ?? root.popouts;
        if (!target || target.currentName !== root.widgetId || target.hasCurrent !== true)
            return;
        target.currentCenter = root.centerAlongBar();
    }

    StyledRect {
        anchors.fill: parent
        radius: Tokens.rounding.full
        color: layer.containsMouse ? Colours.layer(Colours.palette.m3surfaceContainerHigh, 2) : Colours.layer(Colours.palette.m3surfaceContainer, 2)

        MaterialIcon {
            anchors.centerIn: parent
            text: "tune"
            color: Colours.palette.m3onSurface
            fontStyle.pointSize: Tokens.font.icon.small.pointSize
        }

        StateLayer {
            id: layer

            anchors.fill: parent
            radius: parent.radius
            onClicked: root.setPopout(!(root.popouts?.currentName === root.widgetId && root.popouts?.hasCurrent === true))
        }
    }

    Tooltip {
        parent: root.Window.contentItem
        target: root
        text: root.t("pluginName")
    }
}
