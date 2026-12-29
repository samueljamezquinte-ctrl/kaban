// The same starter list is created for new cloud users by the database migration.
export const EXPENSE_CATEGORIES: Record<string, string[]> = {
  Household: ['Rent', 'Electricity', 'Water', 'Internet', 'Groceries', 'Home improvement'],
  Transportation: ['Gas', 'Public transportation', 'Grab', 'Maintenance'],
  'Health & Fitness': ['Gym', 'Supplements', 'Fitness equipment', 'Race registrations', 'Medical expenses'],
  Lifestyle: ['Personal allowance', 'Dates', 'Eating out', 'Travel', 'Entertainment', 'Fellowship'],
  Financial: ['Insurance', 'Debt payments', 'Giving'],
}
export const INCOME_CATEGORIES = ['Salary', 'Business', 'Interest', 'Other income']
export const INSTITUTIONS = ['BPI', 'BDO', 'GoTyme', 'GCash', 'Maya', 'UnionBank', 'Metrobank', 'RCBC', 'Security Bank']
