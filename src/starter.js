export const STARTER = `<?xml version="1.0" encoding="UTF-8"?>
<layout name="my_window" width="300" height="230" version="0.1">
  <window>
    <frame x="80" y="60" width="300" height="230" params="1073774593" style="3" name="my_window_frame" caption="My window" color="0xff418db0">
      <children>
        <text x="14" y="12" width="250" height="17" params="16" style="3" name="title" caption="Hello">
          <variables>
            <var key="mouse_wheel_enabled" value="false" type="Boolean"/>
            <var key="bold" value="true" type="Boolean"/>
          </variables>
        </text>
        <border x="14" y="40" width="250" height="22" params="16" style="4" name="greeting_border">
          <children>
            <input x="5" y="2" width="241" height="17" params="2177" style="3" name="greeting" caption="Welcome!"/>
          </children>
        </border>
        <checkbox x="14" y="74" width="20" height="20" params="17" style="3" name="enabled"/>
        <text x="38" y="75" width="200" height="17" params="16" style="3" name="enabled_label" caption="On">
          <variables>
            <var key="mouse_wheel_enabled" value="false" type="Boolean"/>
          </variables>
        </text>
        <button x="14" y="110" width="90" height="25" params="131089" style="3" name="save" caption="Save" width_min="90" width_max="90"/>
        <button x="112" y="110" width="90" height="25" params="131089" style="5" name="clear" caption="Clear" color="0x0e33934" width_min="90" width_max="90"/>
      </children>
    </frame>
  </window>
</layout>
`;
