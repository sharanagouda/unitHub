import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { PhoneSignInScreen } from '@features/auth/PhoneSignInScreen';
import { useT } from '@i18n';
import type { AuthStackParamList } from './types';

const Stack = createNativeStackNavigator<AuthStackParamList>();

export function AuthNavigator() {
  const t = useT();
  return (
    <Stack.Navigator>
      <Stack.Screen name="PhoneSignIn" component={PhoneSignInScreen} options={{ title: t('auth.signIn') }} />
    </Stack.Navigator>
  );
}
