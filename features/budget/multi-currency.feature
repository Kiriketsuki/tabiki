Feature: Epic 5 — Budget & Money
  As a trip planner
  I want to budget my trip in any currency and see bookings roll up against categories
  So that I can plan within my means and spot over-budget categories before I travel

  Background:
    Given the trip "Japan Spring 2026" with home currency "SGD" exists
    And the app default home currency is "SGD"
    And the exchange rate cache contains "SGD→JPY = 110" fetched today

  Rule: Multi-currency

    Scenario: Enter a category allocation in a foreign currency
      Given a budget plan for "Japan Spring 2026" with home currency "SGD"
      When I set the "food" allocation to "50000" JPY
      Then the stored allocation is approximately "454.55" SGD
      And the category is displayed as "~SGD 454.55" on the dashboard

    Scenario: Stale rates indicator
      Given the exchange rate cache entry for "SGD→JPY" is 10 days old
      And a booking has cost "11000" JPY
      When I open the Budget dashboard
      Then every converted figure shows a "rates may be outdated" indicator
      And the summary computes using the stale cached rate

    Scenario: Offline with no cached rate for a booking currency
      Given the app is offline
      And a booking has cost "200" USD but the cache has no SGD→USD pair
      When I open the Budget dashboard
      Then the booking's cost renders as "USD 200" only
      And the dashboard shows a warning listing bookings skipped from the summary
