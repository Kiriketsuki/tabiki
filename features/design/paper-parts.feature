Feature: Use the paper map with a keyboard
  Scenario: Leave the booking and return to the trip
    Given I open the separate paper sample for Portugal
    When I open the flight from the day index
    Then the paper window shows the booking code
    And Escape returns focus to the same day row
    And the current trip tab has room on both sides
