import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { PhoneSignInScreen } from '@features/auth/PhoneSignInScreen';
import type { AuthStackParamList } from './types';

const Stack = createNativeStackNavigator<AuthStackParamList>();

export function AuthNavigator() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="PhoneSignIn" component={PhoneSignInScreen} options={{ title: 'Sign in' }} />
    </Stack.Navigator>
  );
}
