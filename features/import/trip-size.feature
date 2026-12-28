Feature: Check the size of a trip before the preview
  Scenario: A ZIP file holds too many trip files
    Given a zip of the sample trip with 1000 extra trip files
    When I upload the zip on the import page
    Then the page shows the reason "This trip is too large for Tabiki. It has more than 1,000 trip files."
