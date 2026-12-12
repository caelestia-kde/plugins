pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Layouts
import Quickshell
import Caelestia
import Caelestia.Config
import qs.components
import qs.components.controls
import qs.services
import qs.utils
import "i18n.js" as I18n

ColumnLayout {
    id: root

    property var popouts
    property var screen
    property real scaleOffset: 1.0
    property real fontScale: 1.0
    property bool _isSidebarOpen: false
    Config.screen: root.screen ? root.screen.name : ""

    readonly property string lang: I18n.detect(`${Quickshell.env("LC_ALL") || Quickshell.env("LC_MESSAGES") || Quickshell.env("LANG") || Qt.locale().name || "en"}`)

    implicitWidth: 300
    implicitHeight: layout.implicitHeight + Tokens.padding.medium * 2
    spacing: Tokens.spacing.small

    function t(key) {
        const args = [root.lang, key];
        for (let i = 1; i < arguments.length; i++)
            args.push(arguments[i]);
        return I18n.t.apply(null, args);
    }

    StyledText {
        Layout.alignment: Qt.AlignHCenter
        Layout.topMargin: Tokens.padding.medium
        text: root.t("pluginName")
        color: Colours.palette.m3onSurfaceVariant
        font.pointSize: Tokens.font.body.small.pointSize
        font.weight: Font.Medium
    }

    RowLayout {
        id: layout

        Layout.alignment: Qt.AlignHCenter
        Layout.leftMargin: Tokens.padding.medium
        Layout.rightMargin: Tokens.padding.medium
        Layout.bottomMargin: Tokens.padding.medium
        spacing: Tokens.spacing.medium

        ColumnLayout {
            Layout.alignment: Qt.AlignTop
            Layout.preferredWidth: 78
            spacing: Tokens.spacing.small

            StyledText {
                Layout.alignment: Qt.AlignHCenter
                Layout.maximumWidth: 78
                text: root.t("volume")
                elide: Text.ElideRight
                color: Colours.palette.m3onSurfaceVariant
                font.pointSize: Tokens.font.body.small.pointSize
            }

            OsdSelector {
                Layout.alignment: Qt.AlignHCenter
            }
        }

        ColumnLayout {
            Layout.alignment: Qt.AlignTop
            Layout.preferredWidth: 78
            spacing: Tokens.spacing.small

            StyledText {
                Layout.alignment: Qt.AlignHCenter
                Layout.maximumWidth: 78
                text: root.t("microphone")
                elide: Text.ElideRight
                color: Colours.palette.m3onSurfaceVariant
                font.pointSize: Tokens.font.body.small.pointSize
            }

            MicControls {
                Layout.alignment: Qt.AlignHCenter
            }
        }

        ColumnLayout {
            Layout.alignment: Qt.AlignTop
            Layout.preferredWidth: 78
            spacing: Tokens.spacing.small

            StyledText {
                Layout.alignment: Qt.AlignHCenter
                Layout.maximumWidth: 78
                text: root.t("brightness")
                elide: Text.ElideRight
                color: Colours.palette.m3onSurfaceVariant
                font.pointSize: Tokens.font.body.small.pointSize
            }

            BrightnessControls {
                Layout.alignment: Qt.AlignHCenter
                monitor: root.screen ? Brightness.getMonitorForScreen(root.screen) : null
            }
        }
    }
}
