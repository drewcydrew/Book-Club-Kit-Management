import React from 'react';
import { effectiveDate, intro, operator, sections } from '../components/privacy/content';
import { PolicyPage } from '../components/privacy/policy-page';

// The privacy policy for the store listings, also linked from Account settings.
export default function Privacy() {
  return <PolicyPage title="Privacy Policy" effective={effectiveDate} intro={intro} sections={sections}
    description={`How ${operator} collects, uses and protects personal information in Book Club Paradise.`} />;
}
