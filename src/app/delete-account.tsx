import React from 'react';
import { deletionIntro, deletionSections } from '../components/privacy/deletion';
import { PolicyPage } from '../components/privacy/policy-page';

// How to delete an account, for people without the app installed. Google Play's Data safety form links here.
export default function DeleteAccount() {
  return <PolicyPage title="Delete your account" intro={deletionIntro} sections={deletionSections}
    description="How to delete your Book Club Paradise account and the information held with it." />;
}
