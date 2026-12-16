import { Redirect } from 'expo-router';

// Club schedules moved to Schedule. Home explains that links to the old page no longer work.
export default function ClubSchedule() {
  return <Redirect href="/" />;
}
