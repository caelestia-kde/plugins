pragma Singleton

import QtQuick

// Shared between the plugin root (which receives IPC and polls the driver) and
// the popout item the bar renders.
QtObject {
    property string kind: ""
    property string value: ""
    property int revision: 0

    function setEvent(newKind: string, newValue: string): void {
        kind = newKind;
        value = newValue;
        revision++;
    }
}
