import math


def area_of_square(side):
    return side**2


def area_of_right_triangle(base, height):
    return 0.5 * base * height


def volume_of_cylinder(radius, height):
    return math.pi * (radius**2) * height


def main():
    print("Welcome to the calculator!")

    while True:
        print("What would you like to calculate?")
        print("1. Area of a square")
        print("2. Area of a right triangle")
        print("3. Volume of a cylinder")
        choice = input("Enter 1, 2, or 3: ").strip()

        if choice == "1":
            side = float(input("Enter the side length: "))
            result = area_of_square(side)
            print(f"Area of the square: {result:.2f}")
        elif choice == "2":
            base = float(input("Enter the base: "))
            height = float(input("Enter the height: "))
            result = area_of_right_triangle(base, height)
            print(f"Area of the right triangle: {result}")
        elif choice == "3":
            radius = float(input("Enter the radius: "))
            height = float(input("Enter the height: "))
            result = volume_of_cylinder(radius, height)
            print(f"Volume of the cylinder: {result:.2f}")
        else:
            print("Invalid choice. Please select 1, 2, or 3.")

        again = input("Would you like to calculate again? (yes/no): ").strip().lower()
        if again not in ("yes", "y"):
            print("Goodbye!")
            break


if __name__ == "__main__":
    main()
