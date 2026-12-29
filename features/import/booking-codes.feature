Feature: Keep the words of a trip file
  Scenario: The file gives two booking codes and an unreadable price
    Given a zip of the sample trip with two booking codes and two prices for one flight
    When I upload the zip on the import page
    Then the preview warns "Tabiki will skip the price of a booking on line 28."
    When I import the previewed trip
    Then the trip "portugal-sample" opens
    And the flight shows both booking codes
