import type { User } from 'firebase/auth';
import { BudgetManager } from '@/components/BudgetManager';
import { CategoryManager } from '@/components/CategoryManager';
import { PeopleManager } from '@/components/PeopleManager';
import { RecurringTemplates } from '@/components/RecurringTemplates';
import type { BudgetTemplate, CustomCategory, Person, RecurringTemplate } from '@/lib/types';
import type { SharedData } from './useSharedData';

interface Props {
  page: 'budgets' | 'categories' | 'people' | 'templates';
  data: SharedData;
  user: User;
  profileId: string;
  canEdit: boolean;
  seeSpending: boolean;
  save: (path: string, method: string, data?: unknown) => Promise<void>;
  onLogTemplate: (template: RecurringTemplate) => void;
}

function categoryFields({ name, color, icon }: Partial<CustomCategory>) {
  return { name, color, icon };
}
function personFields({ name, color, icon, relationship }: Partial<Person>) {
  return { name, color, icon, relationship };
}
function budgetTemplateFields({ name, description, budgets, incomeLevel, tags }: Partial<BudgetTemplate>) {
  return { name, description, budgets, incomeLevel, tags };
}

export default function SharedCatalog({ page, data, user, profileId, canEdit, seeSpending, save, onLogTemplate }: Props) {
  function resource(name: string) {
    const path = '/' + name;
    return {
      add: (fields: object) => save(path, 'POST', fields),
      update: (id: string, fields: object) => save(path + '/' + encodeURIComponent(id), 'PATCH', fields),
      remove: (id: string) => save(path + '/' + encodeURIComponent(id), 'DELETE'),
    };
  }
  if (page === 'categories') {
    const categories = resource('categories');
    return <CategoryManager readOnly={!canEdit} customCategories={data.categories} publicCategories={[]}
      onAddCategory={fields => categories.add(categoryFields(fields))}
      onUpdateCategory={(id, fields) => categories.update(id, categoryFields(fields))}
      onDeleteCategory={categories.remove} />;
  }
  if (page === 'people') {
    const people = resource('people');
    return <PeopleManager user={user} readOnly={!canEdit} community={false} customPeople={data.people}
      onAddPerson={fields => people.add(personFields(fields))}
      onUpdatePerson={(id, fields) => people.update(id, personFields(fields))}
      onDeletePerson={people.remove} />;
  }
  if (page === 'templates') {
    const templates = resource('bill-templates');
    return <RecurringTemplates readOnly={!canEdit} userTemplates={data.templates}
      amountStorageKey={'finbuddy-template-custom-amounts:' + user.uid + ':' + profileId}
      onAddTemplate={templates.add} onUpdateTemplate={templates.update} onDeleteTemplate={templates.remove}
      customCategories={data.categories} customPeople={data.people} onUseTemplate={onLogTemplate} />;
  }
  const budgets = resource('budgets'), templates = resource('budget-templates');
  return <BudgetManager readOnly={!canEdit} showSpending={seeSpending}
    budgets={data.budgets} expenses={data.expenses} customCategories={data.categories}
    onAddBudget={({ category, limit }) => budgets.add({ category, limit })}
    onUpdateBudget={(id, { category, limit }) => budgets.update(id, { category, limit })}
    onDeleteBudget={budgets.remove} budgetTemplates={data.budgetTemplates}
    onAddBudgetTemplate={fields => templates.add(budgetTemplateFields(fields))}
    onUpdateBudgetTemplate={(id, fields) => templates.update(id, budgetTemplateFields(fields))}
    onDeleteBudgetTemplate={templates.remove} />;
}
