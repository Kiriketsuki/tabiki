Feature: Epic 5 — Budget & Money
  As a trip planner
  I want to budget my trip in any currency and see bookings roll up against categories
  So that I can plan within my means and spot over-budget categories before I travel

  Background:
    Given the trip "Japan Spring 2026" with home currency "SGD" exists
    And the app default home currency is "SGD"
    And the exchange rate cache contains "SGD→JPY = 110" fetched today

  Rule: Booking cost roll-up

    Scenario: Flight booking auto-counts against flights category
      Given a budget plan for "Japan Spring 2026" with "2000" allocated to flights
      When I add a flight booking "ANA NH803" with cost "88000" JPY
      Then the budget summary shows "800" SGD actual for flights
      And the booking card shows a green pill "remaining 1200 SGD in flights"

    Scenario: Reassign a booking to a different category
      Given a restaurant booking "Ichiran Shibuya" with cost "3000" JPY exists
      And the booking is auto-assigned to "food"
      When I override the booking's budget category to "activities"
      Then a booking_budget_overrides row is persisted with override_category = "activities"
      And the budget summary counts the booking under "activities" instead of "food"

    Scenario: Exclude a booking from the budget
      Given a hotel booking "Grandma's spare room" with cost "0" SGD exists
      When I exclude the booking from the budget
      Then a booking_budget_overrides row is persisted with excluded = 1
      And the booking is not counted in the budget summary
      And the booking card still shows the cost but no budget pill
