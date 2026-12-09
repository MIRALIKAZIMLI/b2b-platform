// Sipariş yolları (F4.6c). Toptancı ve perakendeci ekranı aynı adreste (`/orders`, `/orders/[id]`;
// expo-router grup adı adreste olmadığı için iki grupta aynı ad çakışırdı). Taraf seçili işletmenin
// yeteneğinden (`mobileAreaOf`); oturum veya alan yoksa açılışa döner (`AreaHome` ile aynı kural).
import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { mobileAreaOf } from '../shell/shell-state';
import { shellStyles } from '../shell/shell-styles';
import { useShell } from '../shell/use-shell';
import { OrderDetailScreen } from './order-detail-screen';
import { OrdersScreen } from './orders-screen';

export function OrdersRoute({ screen }: { readonly screen: 'list' | 'detail' }) {
  const shell = useShell();
  if (shell.sessionLoading || (shell.hasSession && shell.me === undefined)) {
    return (
      <View style={shellStyles.center}>
        <ActivityIndicator />
      </View>
    );
  }
  if (!shell.hasSession || shell.me === undefined) return <Redirect href="/" />;
  const result = mobileAreaOf(shell.me);
  if (result.kind !== 'area') return <Redirect href="/" />;
  return screen === 'list' ? (
    <OrdersScreen key={shell.activeBusinessId} side={result.area} />
  ) : (
    <OrderDetailScreen side={result.area} />
  );
}
