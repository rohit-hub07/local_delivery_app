import React from "react";
import { Image, StyleProp, View, ViewStyle } from "react-native";
import { COLORS } from "../theme/tokens";

const LOGO = require("../../assets/oAaGaya.png");

type AppLogoProps = {
  size?: number;
  style?: StyleProp<ViewStyle>;
};

export default function AppLogo({ size = 76, style }: AppLogoProps) {
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: COLORS.white,
          borderWidth: 1.5,
          borderColor: COLORS.border,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          alignSelf: "center",
          marginBottom: 18,
        },
        style,
      ]}
    >
      <Image
        source={LOGO}
        resizeMode="contain"
        style={{ width: size * 0.88, height: size * 0.88 }}
      />
    </View>
  );
}
