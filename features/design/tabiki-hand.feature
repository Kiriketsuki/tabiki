Feature: A traveller can read handwritten names without a signal
  Scenario: The trip title and place names keep their line on the offline copy
    Given Tabiki has saved the app on this device
    When I open the handwriting proof without a signal
    Then Tabiki Hand fits "Portugal Sample" on one title line
    And Japanese, Thai and Arabic names share the handwritten baseline
