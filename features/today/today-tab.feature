Feature: Today in the main bar
  Scenario: A trip runs today but the saved list was empty
    Given the sample trip is on the phone
    And the clock shows 13:05 on 2027-05-14 in Lisbon
    And I open Settings with no trips in the saved list for Today
    When I tap "Trips"
    Then the link "Today" leads to "/trips/portugal-sample/today"
