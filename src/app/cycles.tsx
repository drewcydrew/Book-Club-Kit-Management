import { Redirect } from 'expo-router';

// Cycles became plans, which are managed in Admin. Kept so old links and bookmarks still work.
export default function Cycles() {
  return <Redirect href="/admin" />;
}
