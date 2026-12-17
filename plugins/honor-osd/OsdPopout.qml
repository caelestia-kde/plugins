pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Layouts
import Quickshell
import Caelestia.Config
import qs.components
import qs.services
import qs.utils
import "i18n.js" as I18n

// Content of the native bar popout: the shell draws the plate, this item only
// paints the icon and the two lines of text.
Item {
    id: root

    property bool _isSidebarOpen: false
    property real fontScale: 1.0
    property real scaleOffset: 1.0
    readonly property real popoutMargin: Tokens.padding.medium
    readonly property string lang: I18n.detect(`${Quickshell.env("LC_ALL") || Quickshell.env("LC_MESSAGES") || Quickshell.env("LANG") || Qt.locale().name || "en"}`)
    readonly property string kind: HonorOsdState.kind
    readonly property string value: HonorOsdState.value
    readonly property var info: root.resolve()

    implicitWidth: 300
    implicitHeight: Tokens.font.title.small.pointSize * 2 + Tokens.padding.large

    function t(key) {
        const args = [root.lang, key];
        for (let i = 1; i < arguments.length; i++)
            args.push(arguments[i]);
        return I18n.t.apply(null, args);
    }

    function resolve(): var {
        if (root.kind === "profile") {
            const mode = String(root.value);
            const smart = mode === "0" || mode === "balanced";
            const performance = mode === "1" || mode === "performance";
            const hunter = mode === "3";
            return {
                icon: hunter ? "local_fire_department" : smart ? "eco" : "speed",
                title: smart ? root.t("profileSmart") : hunter ? root.t("profileHunter") : performance ? root.t("profilePerformance") : mode,
                detail: root.t("profileTitle")
            };
        }
        if (root.kind === "camera")
            return {
                icon: root.value === "on" ? "videocam" : "videocam_off",
                title: root.t("cameraTitle"),
                detail: root.value === "on" ? root.t("stateOn") : root.t("stateOff")
            };
        if (root.kind === "touchpad")
            return {
                icon: "touch_app",
                title: root.t("touchpadTitle"),
                detail: root.value === "on" ? root.t("stateOn") : root.t("stateOff")
            };
        if (root.kind === "kbd") {
            const mode = String(root.value);
            return {
                icon: "keyboard",
                title: root.t("kbdTitle"),
                detail: mode === "off" ? root.t("kbdOff") : mode === "low" ? root.t("kbdLow") : mode === "high" ? root.t("kbdHigh") : mode === "auto" ? root.t("kbdAuto") : root.t("kbdUnknown")
            };
        }
        if (root.kind === "refresh")
            return {
                icon: "monitor",
                title: root.t("refreshValue", root.value),
                detail: root.t("refreshTitle")
            };
        return {
            icon: "info",
            title: root.kind,
            detail: root.value
        };
    }

    RowLayout {
        anchors.fill: parent
        spacing: Tokens.spacing.medium

        MaterialIcon {
            text: root.info.icon
            fontStyle: Tokens.font.icon.large
            color: Colours.palette.m3primary
        }

        ColumnLayout {
            Layout.fillWidth: true
            spacing: 0

            StyledText {
                Layout.fillWidth: true
                text: root.info.title
                font: Tokens.font.title.small
                color: Colours.palette.m3onSurface
                elide: Text.ElideRight
            }

            StyledText {
                Layout.fillWidth: true
                text: root.info.detail
                font: Tokens.font.body.small
                color: Colours.palette.m3onSurfaceVariant
                elide: Text.ElideRight
            }
        }
    }
}
