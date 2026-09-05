Feature: Epic 5 — Budget & Money
  As a trip planner
  I want to budget my trip in any currency and see bookings roll up against categories
  So that I can plan within my means and spot over-budget categories before I travel

  Background:
    Given the trip "Japan Spring 2026" with home currency "SGD" exists
    And the app default home currency is "SGD"
    And the exchange rate cache contains "SGD→JPY = 110" fetched today

  Rule: Creating a budget plan

    Scenario: Create a budget during trip creation
      When I create a trip "Hokkaido Ski 2027" with home currency "SGD"
      And I fill in the optional budget step with total "5000"
      And I allocate "1500" to flights, "1200" to hotels, "800" to food, "800" to activities, "200" to misc
      Then a BudgetPlan row is persisted for "Hokkaido Ski 2027"
      And 5 BudgetCategory rows are persisted with the given allocations

    Scenario: Skip the budget step during trip creation
      When I create a trip "Weekend in KL" and skip the budget step
      Then no BudgetPlan row is persisted for "Weekend in KL"
      And opening the Budget tab shows the "No budget set up yet" empty state
      And clicking the CTA opens the budget setup form
